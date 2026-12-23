'use strict';
const fs = require('node:fs');
const path = require('node:path');
const store = require('./store.js');

const FOLDER = 'keystash';

const DEFAULT_FILES = {
  '.env': 'development',
  '.env.local': 'development',
  '.env.development': 'development',
  '.env.staging': 'staging',
  '.env.production': 'production',
};

const SCRIPTS = {
  'env:push': 'keystash push',
  'env:pull': 'keystash pull',
  'env:check': 'keystash check',
};

function guide(api) {
  return `# Keystash setup

This folder was created by the \`keystash\` npm package. It pushes your \`.env\` files to your Keystash project and pulls them back.
Only values that are new or changed are saved, so pushing again never re-sends everything.

## 1. Create an API key (once, by a project admin)

1. Open Keystash, pick the project, go to **Settings → API keys**.
2. Create a key and copy it. It is shown only once.
3. Paste it into \`keystash/.env.keystash\`:

\`\`\`
KEYSTASH_API_KEY=ks_xxxxxxxxxxxxxxxx
\`\`\`

This file is git-ignored. In CI, set \`KEYSTASH_API_KEY\` as a secret instead.

## 2. Push

\`\`\`bash
npm run env:push          # pushes every env file listed in keystash/keystash.config.json
npm run env:check         # shows which project your key belongs to
npx keystash push .env.production --env production    # one specific file
npx keystash push --dry-run                           # show what would be sent
npx keystash push --all                               # ignore local memory and re-check everything
\`\`\`

\`keystash/keystash.config.json\` decides which file goes to which environment:

\`\`\`json
{
  "api": "${api}",
  "files": { ".env": "development", ".env.production": "production" }
}
\`\`\`

## 3. Pull

Any project member can pull with their own Keystash account. No API key is needed.

\`\`\`bash
npx keystash login          # once per computer
npx keystash pull local     # development values -> .env
npx keystash pull staging   # staging values -> .env.staging
npx keystash pull prod      # production values -> .env.production
npx keystash pull --all     # every environment
\`\`\`

Names that exist only in your file are kept, and you are asked before a local value is replaced.
Members who are not admins also need the project access signature. Add \`"project": "My-API"\` to
\`keystash/keystash.config.json\` so teammates are not asked which project this is.

## 4. Scripts in package.json

The installer adds these for you if they were missing:

\`\`\`json
"scripts": {
  "env:push": "keystash push",
  "env:pull": "keystash pull",
  "env:check": "keystash check"
}
\`\`\`

To push automatically before a deploy, call it from another script, for example
\`"predeploy": "npm run env:push"\`.

## Good to know

- The key only works for one project, and can only add or update values (never read or delete). Pulling uses your own login instead.
- Never commit \`.env\` files or \`keystash/.env.keystash\`.
- If the key stops working, ask an admin to create a new one (Settings → API keys).
`;
}

const NOTE = `
  keystash is installed.
  -------------------------------------------------------------
  1. Admin: create an API key in Keystash (Settings -> API keys).
  2. Paste it into  keystash/.env.keystash   (KEYSTASH_API_KEY=...)
  3. Run            npm run env:push
  Teammates: npx keystash login, then npx keystash pull local|staging|prod
  Full steps: keystash/KEYSTASH.md
  -------------------------------------------------------------
`;

function ensureFile(file, content) {
  if (fs.existsSync(file)) return false;
  fs.writeFileSync(file, content);
  return true;
}

function addScripts(root) {
  const file = path.join(root, 'package.json');
  if (!fs.existsSync(file)) return [];
  const raw = fs.readFileSync(file, 'utf8');
  const pkg = JSON.parse(raw);
  pkg.scripts = pkg.scripts || {};
  const added = [];
  for (const [name, command] of Object.entries(SCRIPTS)) {
    if (!pkg.scripts[name]) {
      pkg.scripts[name] = command;
      added.push(name);
    }
  }
  if (added.length) {
    const indent = /^\{\r?\n(\s+)"/.exec(raw)?.[1] || '  ';
    fs.writeFileSync(file, `${JSON.stringify(pkg, null, indent)}${raw.endsWith('\n') ? '\n' : ''}`);
  }
  return added;
}

/** Creates ./keystash with the guide, config and key file; safe to run again. */
function setupProject(root) {
  const dir = path.join(root, FOLDER);
  fs.mkdirSync(dir, { recursive: true });
  const api = store.DEFAULT_API;
  const created = [];
  const make = (name, content) => {
    if (ensureFile(path.join(dir, name), content)) created.push(`${FOLDER}/${name}`);
  };
  make('keystash.config.json', `${JSON.stringify({ api, files: DEFAULT_FILES }, null, 2)}\n`);
  make('.env.keystash', '# Paste the API key an admin created in Keystash (Settings -> API keys).\nKEYSTASH_API_KEY=\n');
  make('.gitignore', '.env.keystash\n.state.json\n');
  // The guide is refreshed on every install so it matches the installed version.
  fs.writeFileSync(path.join(dir, 'KEYSTASH.md'), guide(api));
  created.push(`${FOLDER}/KEYSTASH.md`);
  const scripts = addScripts(root);
  return { dir, created, scripts };
}

module.exports = { FOLDER, DEFAULT_FILES, NOTE, setupProject };
