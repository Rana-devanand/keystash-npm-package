'use strict';
const fs = require('node:fs');
const readline = require('node:readline');
const store = require('./store.js');
const { createClient, login, KeystashError } = require('./client.js');
const { parseEnv, formatEnv } = require('./env-file.js');
const { findApiKey, keyPushCommand, checkCommand } = require('./key-push.js');
const { setupProject, NOTE } = require('./setup.js');

const BATCH = 50;

function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      rl._writeToOutput = (text) => {
        if (text.includes(question)) rl.output.write(text);
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer.trim());
    });
  });
}

function resolveApi(opts) {
  const api = opts.api || process.env.KEYSTASH_API || store.load().api || store.loadProjectConfig().api || store.DEFAULT_API;
  return api.replace(/\/+$/, '');
}

/** Signed-in client from the saved login, or from KEYSTASH_EMAIL / KEYSTASH_PASSWORD (for CI). */
async function connect(opts) {
  const api = resolveApi(opts);
  const saved = store.load();
  if (saved.accessToken && (!saved.api || saved.api === api)) return createClient({ api, creds: saved });
  const { KEYSTASH_EMAIL: email, KEYSTASH_PASSWORD: password } = process.env;
  if (email && password) {
    const creds = await login(api, email, password);
    return createClient({ api, creds });
  }
  throw new KeystashError('Not signed in. Run "keystash login" first (or set KEYSTASH_EMAIL and KEYSTASH_PASSWORD).', 401);
}

async function findProject(client, wanted) {
  const { projects } = await client.get('/projects');
  const lower = wanted.toLowerCase();
  const matches = projects.filter((p) => p.id === wanted || p.name.toLowerCase() === lower);
  if (matches.length === 1) return matches[0];
  if (matches.length > 1) {
    throw new KeystashError(`More than one project is called "${wanted}". Use its id instead:\n${matches.map((p) => `  ${p.id}  ${p.name}`).join('\n')}`);
  }
  const names = projects.map((p) => `  ${p.name}`).join('\n') || '  (none)';
  throw new KeystashError(`No project called "${wanted}" in your account. Your projects:\n${names}`);
}

function target(opts) {
  const config = store.loadProjectConfig();
  const project = opts.project || process.env.KEYSTASH_PROJECT || config.project;
  const environment = opts.env || process.env.KEYSTASH_ENV || config.environment || 'development';
  if (!project) throw new KeystashError('Say which project: --project NAME, KEYSTASH_PROJECT, or "project" in keystash.json.');
  return { project, environment };
}

async function loginCommand(opts) {
  const api = resolveApi(opts);
  const email = opts.email || process.env.KEYSTASH_EMAIL || (await ask('Email: '));
  const password = process.env.KEYSTASH_PASSWORD || (await ask('Password: ', { hidden: true }));
  const creds = await login(api, email, password);
  store.save({ api, ...creds });
  console.log(`Signed in as ${creds.user.email} (${api}).`);
}

function logoutCommand() {
  store.clear();
  console.log('Signed out. Saved login removed.');
}

async function whoamiCommand(opts) {
  const client = await connect(opts);
  const { user } = await client.get('/auth/me');
  console.log(`${user.email} (${resolveApi(opts)})`);
}

async function projectsCommand(opts) {
  const client = await connect(opts);
  const { projects } = await client.get('/projects');
  if (!projects.length) {
    console.log('You have no projects yet.');
    return;
  }
  for (const p of projects) console.log(`${p.name}${p.group_name ? `  [${p.group_name}]` : ''}  ${p.id}`);
}

async function pushItems(client, project, environment, items) {
  let saved = 0;
  const failed = [];
  for (let i = 0; i < items.length; i += BATCH) {
    const chunk = items.slice(i, i + BATCH).map((item) => ({ environment, name: item.name, value: item.value }));
    const result = await client.post(`/projects/${project.id}/secrets/bulk`, { items: chunk });
    saved += result.succeeded;
    for (const r of result.results.filter((x) => !x.success)) failed.push(`${r.name}: ${r.error}`);
  }
  return { saved, failed };
}

async function pushCommand(opts, args) {
  // With a project API key (the normal way) only new or changed values are sent.
  const apiKey = findApiKey(opts);
  if (apiKey) return keyPushCommand(opts, args, apiKey);
  if (!opts.project && !process.env.KEYSTASH_PROJECT && !store.loadProjectConfig().project) {
    throw new KeystashError('No API key found. Put KEYSTASH_API_KEY=... in keystash/.env.keystash (an admin creates it in Keystash under Settings -> API keys). Run "keystash init" if the keystash folder is missing.');
  }
  const { project: wanted, environment } = target(opts);
  const file = args[0] || '.env';
  let items;
  if (opts.set) {
    items = opts.set.map((pair) => {
      const at = pair.indexOf('=');
      if (at < 1) throw new KeystashError(`"${pair}" is not NAME=VALUE`);
      return { name: pair.slice(0, at), value: pair.slice(at + 1) };
    });
  } else {
    if (!fs.existsSync(file)) throw new KeystashError(`File not found: ${file}`);
    items = parseEnv(fs.readFileSync(file, 'utf8'));
  }
  const empty = items.filter((i) => i.value === '');
  items = items.filter((i) => i.value !== '');
  if (empty.length) console.log(`Skipped ${empty.length} empty value(s): ${empty.map((i) => i.name).join(', ')}`);
  if (!items.length) throw new KeystashError('There are no values to push.');

  const client = await connect(opts);
  const project = await findProject(client, wanted);
  if (opts.dryRun) {
    console.log(`Would push ${items.length} value(s) to ${project.name} / ${environment}: ${items.map((i) => i.name).join(', ')}`);
    return;
  }
  const { saved, failed } = await pushItems(client, project, environment, items);
  console.log(`Pushed ${saved} of ${items.length} value(s) to ${project.name} / ${environment}.`);
  if (failed.length) {
    console.error(failed.map((f) => `  failed  ${f}`).join('\n'));
    process.exitCode = 1;
  }
}

async function pullCommand(opts, args) {
  const { project: wanted, environment } = target(opts);
  const out = args[0] || opts.out || '.env';
  if (fs.existsSync(out) && !opts.force) throw new KeystashError(`${out} already exists. Use --force to overwrite it.`);
  const client = await connect(opts);
  const project = await findProject(client, wanted);
  const { secrets } = await client.get(`/projects/${project.id}/secrets`);
  const wantedSecrets = secrets.filter((s) => s.environment === environment && s.latestVersion);
  if (!wantedSecrets.length) throw new KeystashError(`${project.name} has no values in "${environment}".`);

  const signature = opts.signature || process.env.KEYSTASH_SIGNATURE;
  const items = [];
  for (const secret of wantedSecrets) {
    const result = await client.post(`/projects/${project.id}/secrets/${secret.id}/reveal`, signature ? { signature } : {});
    items.push({ name: secret.name, value: result.value });
  }
  fs.writeFileSync(out, formatEnv(items), { mode: 0o600 });
  console.log(`Wrote ${items.length} value(s) from ${project.name} / ${environment} to ${out}.`);
}

function initCommand() {
  const result = setupProject(process.cwd());
  console.log(NOTE);
  console.log(`Created/updated: ${result.created.join(', ')}`);
  if (result.scripts.length) console.log(`Added package.json scripts: ${result.scripts.join(', ')}`);
}

module.exports = { initCommand, checkCommand, loginCommand, logoutCommand, whoamiCommand, projectsCommand, pushCommand, pullCommand, KeystashError };
