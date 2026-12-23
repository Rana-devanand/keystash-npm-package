'use strict';
// Runs after `npm install keystash`. It must never make the install fail.
const path = require('node:path');

try {
  const root = process.env.INIT_CWD;
  const isGlobal = process.env.npm_config_global === 'true';
  const packageRoot = path.resolve(__dirname, '..');
  if (root && !isGlobal && path.resolve(root) !== packageRoot) {
    const { setupProject, NOTE } = require('./setup.js');
    const result = setupProject(root);
    console.log(NOTE);
    if (result.scripts.length) console.log(`  Added package.json scripts: ${result.scripts.join(', ')}\n`);
  }
} catch (error) {
  console.log(`keystash: setup skipped (${error.message}). Run "npx keystash init" to try again.`);
}
