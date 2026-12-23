'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { call, KeystashError } = require('./client.js');
const { parseEnv, updateEnv } = require('./env-file.js');
const { findApiKey, apiBase, keystashConfig } = require('./key-push.js');
const { DEFAULT_FILES } = require('./setup.js');
const store = require('./store.js');

const ALIASES = { local: 'development', dev: 'development', stage: 'staging', prod: 'production' };
const NAME = /^[A-Za-z_][A-Za-z0-9_.-]*$/;

const isFile = (arg) => /[./\\]/.test(arg);

/** The stored environment a typed name means. An exact name always wins over a short one. */
function resolveEnvironment(wanted, available) {
  const lower = wanted.toLowerCase();
  const found = available.find((name) => name === wanted)
    ?? available.find((name) => name.toLowerCase() === lower)
    ?? available.find((name) => name.toLowerCase() === ALIASES[lower]);
  if (!found) {
    throw new KeystashError(`There are no values for "${wanted}". This project has: ${available.join(', ') || '(nothing yet)'}.`);
  }
  return found;
}

/** The file an environment is written to: the first one mapped to it in keystash.config.json. */
function fileFor(environment, files) {
  const mapped = Object.entries(files).find(([, name]) => name === environment);
  if (mapped) return mapped[0];
  if (!/^[A-Za-z0-9_-]+$/.test(environment)) {
    throw new KeystashError(`Say which file to write "${environment}" to: keystash pull FILE --env "${environment}"`);
  }
  return `.env.${environment}`;
}

/** Works out [{ environment, file }] from the arguments, e.g. `pull prod`, `pull local staging`, `pull --all`. */
function planPull(opts, args, available, cwd) {
  const config = { ...store.loadProjectConfig(cwd), ...keystashConfig(cwd) };
  const files = { ...(config.files || {}), ...DEFAULT_FILES, ...(config.files || {}) };
  const names = args.filter((arg) => !isFile(arg));
  const targets = [...args.filter(isFile), ...(opts.out ? [opts.out] : [])];
  if (targets.length > 1) throw new KeystashError('Give one output file at a time.');
  const [file] = targets;
  if (opts.env) names.push(opts.env);
  if (opts.all) {
    if (names.length || file) throw new KeystashError('--all pulls every environment to its own file; do not combine it with an environment or a file.');
    if (!available.length) throw new KeystashError('This project has no values yet.');
    names.push(...available);
  }
  if (!names.length) {
    names.push((file && files[path.basename(file)]) || process.env.KEYSTASH_ENV || config.environment || 'development');
  }
  const environments = [...new Set(names.map((name) => resolveEnvironment(name, available)))];
  if (file && environments.length > 1) throw new KeystashError('One file can only hold one environment. Leave the file out to use the default files.');
  return environments.map((environment) => ({ environment, file: file || fileFor(environment, files) }));
}

/** Project from --project, KEYSTASH_PROJECT, a config file, the repo's API key, or a question. */
async function chooseProject(client, opts, { ask, findProject, cwd }) {
  const wanted = opts.project || process.env.KEYSTASH_PROJECT || store.loadProjectConfig(cwd).project || keystashConfig(cwd).project;
  if (wanted) return findProject(client, wanted);

  const key = findApiKey(opts, cwd);
  if (key) {
    try {
      const { projectId } = await call(apiBase(opts, cwd), 'GET', '/cli/whoami', { token: key });
      return await findProject(client, projectId);
    } catch {
      // A revoked key, or one for a project this person is not in: choose another way.
    }
  }

  const { projects } = await client.get('/projects');
  if (!projects.length) throw new KeystashError('You are not a member of any project yet.');
  if (projects.length === 1) return projects[0];
  if (!process.stdin.isTTY) throw new KeystashError('Say which project: --project NAME, KEYSTASH_PROJECT, or "project" in keystash/keystash.config.json.');
  projects.forEach((project, index) => console.log(`  ${index + 1}. ${project.name}`));
  const chosen = projects[Number(await ask('Which project? Number: ')) - 1];
  if (!chosen) throw new KeystashError('That is not one of the numbers.');
  console.log(`Tip: add "project": ${JSON.stringify(chosen.name)} to keystash/keystash.config.json to skip this question.`);
  return chosen;
}

async function fetchValues(client, project, environments, opts, ask) {
  const send = (signature) => client.post(`/projects/${project.id}/secrets/pull`, {
    environments,
    ...(signature ? { signature, remember: Boolean(opts.remember) } : {}),
  });
  const signature = opts.signature || process.env.KEYSTASH_SIGNATURE;
  try {
    return await send(signature);
  } catch (error) {
    if (error.status === 404) throw new KeystashError('This Keystash server does not support pull yet. Update the server first.', 404);
    const needsSignature = error.status === 403 && /^Enter the project access signature/.test(error.message);
    if (!needsSignature || signature) throw error;
    if (!process.stdin.isTTY) throw new KeystashError(`${error.message}. Use --signature CODE or KEYSTASH_SIGNATURE.`, 403);
    return send(await ask('Project access signature (ask an admin): ', { hidden: true }));
  }
}

function warnIfNotIgnored(file) {
  const result = spawnSync('git', ['check-ignore', '-q', '--', path.basename(file)], { cwd: path.dirname(path.resolve(file)), stdio: 'ignore' });
  // 1 = inside a repository and not ignored; anything else means ignored, no repository, or no git.
  if (result.status === 1) console.warn(`  warning  ${file} is not in .gitignore. Add it before you commit.`);
}

/** Writes one environment. Local-only names are kept; differing local values need a yes or --force. */
async function writeEnvironment({ project, environment, file, items, opts, ask, cwd }) {
  const label = `${project.name} / ${environment} -> ${file}`;
  const target = path.resolve(cwd, file);
  const skipped = items.filter((item) => !NAME.test(item.name));
  const usable = items.filter((item) => NAME.test(item.name));
  if (skipped.length) console.warn(`  skipped  ${skipped.map((item) => JSON.stringify(item.name)).join(', ')} (not valid .env names)`);

  const text = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
  const local = new Map(parseEnv(text).map((item) => [item.name, item.value]));
  const added = usable.filter((item) => !local.get(item.name));
  const changed = usable.filter((item) => local.get(item.name) && local.get(item.name) !== item.value);
  if (!added.length && !changed.length) {
    console.log(`${label}: already up to date (${usable.length} value${usable.length === 1 ? '' : 's'}).`);
    return true;
  }
  const names = (list) => list.map((item) => item.name).join(', ');
  if (opts.dryRun) {
    console.log(`${label}: would add ${added.length} and change ${changed.length}.`);
    if (added.length) console.log(`  new      ${names(added)}`);
    if (changed.length) console.log(`  changed  ${names(changed)}`);
    return true;
  }
  if (changed.length && !opts.force) {
    console.log(`${file} has different values for: ${names(changed)}`);
    const yes = process.stdin.isTTY && /^y(es)?$/i.test(await ask('Replace them with the Keystash values? (y/N) '));
    if (!yes) {
      console.error(`${label}: not changed.${process.stdin.isTTY ? '' : ' Use --force to replace your local values.'}`);
      return false;
    }
  }
  fs.writeFileSync(target, updateEnv(text, usable), { mode: 0o600 });
  console.log(`${label}: ${added.length} new, ${changed.length} updated, ${usable.length - added.length - changed.length} unchanged.`);
  warnIfNotIgnored(target);
  return true;
}

async function runPull(client, opts, args, { ask, findProject, cwd = process.cwd() }) {
  const project = await chooseProject(client, opts, { ask, findProject, cwd });
  const { secrets } = await client.get(`/projects/${project.id}/secrets`);
  const available = [...new Set(secrets.filter((secret) => secret.latestVersion).map((secret) => secret.environment))];
  const plan = planPull(opts, args, available, cwd);
  const { items, failed } = await fetchValues(client, project, plan.map((entry) => entry.environment), opts, ask);

  for (const { environment, file } of plan) {
    const mine = items.filter((item) => item.environment === environment);
    if (!(await writeEnvironment({ project, environment, file, items: mine, opts, ask, cwd }))) process.exitCode = 1;
  }
  for (const failure of failed) {
    console.error(`  failed   ${failure.environment}/${failure.name}: the stored value could not be decrypted`);
    process.exitCode = 1;
  }
}

module.exports = { runPull, planPull, resolveEnvironment };
