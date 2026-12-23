'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHmac } = require('node:crypto');
const { call, KeystashError } = require('./client.js');
const { parseEnv } = require('./env-file.js');
const { FOLDER, DEFAULT_FILES } = require('./setup.js');
const store = require('./store.js');

const CHUNK = 200;

function readDotenvValue(file, name) {
  try {
    const item = parseEnv(fs.readFileSync(file, 'utf8')).find((entry) => entry.name === name);
    return item ? item.value : '';
  } catch {
    return '';
  }
}

function keystashConfig(cwd) {
  try {
    return JSON.parse(fs.readFileSync(path.join(cwd, FOLDER, 'keystash.config.json'), 'utf8'));
  } catch {
    return {};
  }
}

/** API key from --key, KEYSTASH_API_KEY, or keystash/.env.keystash. */
function findApiKey(opts, cwd = process.cwd()) {
  return (opts.key || process.env.KEYSTASH_API_KEY || readDotenvValue(path.join(cwd, FOLDER, '.env.keystash'), 'KEYSTASH_API_KEY') || '').trim();
}

function apiBase(opts, cwd = process.cwd()) {
  const api = opts.api || process.env.KEYSTASH_API || keystashConfig(cwd).api || store.DEFAULT_API;
  return api.replace(/\/+$/, '');
}

// What was pushed last time, so unchanged values are not even sent. Hashed with the key, never stored in clear.
function stateFile(cwd) {
  return path.join(cwd, FOLDER, '.state.json');
}

function loadState(cwd) {
  try {
    return JSON.parse(fs.readFileSync(stateFile(cwd), 'utf8'));
  } catch {
    return {};
  }
}

function saveState(cwd, state) {
  try {
    fs.mkdirSync(path.join(cwd, FOLDER), { recursive: true });
    fs.writeFileSync(stateFile(cwd), JSON.stringify(state, null, 2));
  } catch {
    // The memory is only an optimisation; the server still skips unchanged values.
  }
}

const fingerprint = (key, environment, item) =>
  createHmac('sha256', key).update(`${environment}\n${item.name}\n${item.value}`).digest('hex');

/** [{ file, environment }] from an explicit file, or every configured env file that exists. */
function planFiles(args, opts, cwd) {
  if (args.length) {
    return args.map((file) => {
      const environment = opts.env || keystashConfig(cwd).files?.[path.basename(file)] || DEFAULT_FILES[path.basename(file)];
      if (!environment) throw new KeystashError(`Which environment is ${file}? Add --env production (or staging, development).`);
      return { file, environment };
    });
  }
  const files = { ...DEFAULT_FILES, ...(keystashConfig(cwd).files || {}) };
  const found = Object.entries(files)
    .filter(([file]) => fs.existsSync(path.join(cwd, file)))
    .map(([file, environment]) => ({ file, environment: opts.env || environment }));
  if (!found.length) throw new KeystashError('No .env files found. Create one (for example .env or .env.production) or pass a file: keystash push .env.production --env production');
  return found;
}

async function checkCommand(opts) {
  const key = findApiKey(opts);
  if (!key) throw new KeystashError('No API key. Put KEYSTASH_API_KEY=... in keystash/.env.keystash (an admin creates it in Settings -> API keys).');
  const info = await call(apiBase(opts), 'GET', '/cli/whoami', { token: key });
  console.log(`API key is valid. Project: ${info.projectName}`);
}

async function keyPushCommand(opts, args, key) {
  const cwd = process.cwd();
  const api = apiBase(opts, cwd);
  const state = loadState(cwd);
  const plan = planFiles(args, opts, cwd);
  let sentAny = false;
  let failures = 0;

  for (const { file, environment } of plan) {
    const target = path.resolve(cwd, file);
    if (!fs.existsSync(target)) throw new KeystashError(`File not found: ${file}`);
    const all = parseEnv(fs.readFileSync(target, 'utf8')).filter((item) => item.value !== '');
    const memory = state[environment] || {};
    const changed = all.filter((item) => opts.all || memory[item.name] !== fingerprint(key, environment, item));

    if (!changed.length) {
      console.log(`${file} -> ${environment}: nothing new (${all.length} value${all.length === 1 ? '' : 's'} already pushed).`);
      continue;
    }
    if (opts.dryRun) {
      console.log(`${file} -> ${environment}: would push ${changed.length} of ${all.length}: ${changed.map((i) => i.name).join(', ')}`);
      continue;
    }

    const summary = { created: [], updated: [], unchanged: [], failed: [] };
    let projectName = '';
    for (let i = 0; i < changed.length; i += CHUNK) {
      const result = await call(api, 'POST', '/cli/push', { token: key, body: { environment, items: changed.slice(i, i + CHUNK) } });
      projectName = result.projectName;
      for (const field of Object.keys(summary)) summary[field].push(...(result[field] || []));
    }
    sentAny = true;
    // Remember everything that is now stored (saved or already identical on the server).
    const failedNames = new Set(summary.failed.map((f) => f.name));
    for (const item of changed) if (!failedNames.has(item.name)) memory[item.name] = fingerprint(key, environment, item);
    state[environment] = memory;

    console.log(`${file} -> ${projectName} / ${environment}: ${summary.created.length} new, ${summary.updated.length} updated, ${summary.unchanged.length} unchanged.`);
    if (summary.created.length) console.log(`  new      ${summary.created.join(', ')}`);
    if (summary.updated.length) console.log(`  updated  ${summary.updated.join(', ')}`);
    for (const failure of summary.failed) console.error(`  failed   ${failure.name}: ${failure.error}`);
    failures += summary.failed.length;
  }
  if (sentAny) saveState(cwd, state);
  if (failures) process.exitCode = 1;
}

module.exports = { findApiKey, apiBase, keystashConfig, keyPushCommand, checkCommand };
