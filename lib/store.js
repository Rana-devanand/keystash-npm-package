'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DEFAULT_API = 'https://key-stash-be.vercel.app/api';
const dir = () => process.env.KEYSTASH_HOME || path.join(os.homedir(), '.keystash');
const file = () => path.join(dir(), 'credentials.json');

function load() {
  try {
    return JSON.parse(fs.readFileSync(file(), 'utf8'));
  } catch {
    return {};
  }
}

function save(data) {
  fs.mkdirSync(dir(), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file(), JSON.stringify(data, null, 2), { mode: 0o600 });
}

function clear() {
  try { fs.unlinkSync(file()); } catch { /* already signed out */ }
}

/** Project defaults from ./keystash.json, so a repo can just run `keystash push`. */
function loadProjectConfig(cwd = process.cwd()) {
  try {
    return JSON.parse(fs.readFileSync(path.join(cwd, 'keystash.json'), 'utf8'));
  } catch {
    return {};
  }
}

module.exports = { DEFAULT_API, load, save, clear, loadProjectConfig };
