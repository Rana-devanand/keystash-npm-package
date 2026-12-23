#!/usr/bin/env node
'use strict';
const lib = require('../lib/index.js');

const HELP = `keystash - push and pull project environment values

Usage
  keystash init                      create the keystash/ folder, guide and package.json scripts
  keystash check                     confirm your API key and show its project
  keystash push [file ...] [--env ENV] [--dry-run] [--all]   push new/changed values using your API key
  keystash login [--api URL] [--email EMAIL]   (alternative: sign in with your own account)
  keystash logout
  keystash whoami
  keystash projects
  keystash push [file] --project NAME [--env ENV] [--dry-run]
  keystash push --project NAME --env production --set KEY=VALUE [--set KEY2=VALUE2]
  keystash pull [ENV ...] [--project NAME] [--dry-run] [--force]   write values to your .env files (needs login)
      keystash pull local       development values -> .env
      keystash pull staging     staging values     -> .env.staging
      keystash pull prod        production values  -> .env.production
      keystash pull --all       every environment, each to its own file
      keystash pull FILE --env ENV      write one environment to a file of your choice
      --signature CODE [--remember]     project access signature, for members who are not admins

Defaults can live in keystash.json: { "project": "My-API", "environment": "development" }
Environment variables: KEYSTASH_API, KEYSTASH_PROJECT, KEYSTASH_ENV, KEYSTASH_SIGNATURE,
KEYSTASH_EMAIL + KEYSTASH_PASSWORD (non-interactive sign-in for CI).`;

const FLAGS = {
  '--api': 'api',
  '--key': 'key',
  '--email': 'email',
  '--project': 'project',
  '-p': 'project',
  '--env': 'env',
  '-e': 'env',
  '--out': 'out',
  '--signature': 'signature',
};

function parse(argv) {
  const opts = {};
  const args = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--force') opts.force = true;
    else if (arg === '--all') opts.all = true;
    else if (arg === '--remember') opts.remember = true;
    else if (arg === '--set') {
      if (argv[i + 1] === undefined) throw new lib.KeystashError('--set needs KEY=VALUE');
      i += 1;
      (opts.set ||= []).push(argv[i]);
    } else if (FLAGS[arg]) {
      if (argv[i + 1] === undefined) throw new lib.KeystashError(`${arg} needs a value`);
      i += 1;
      opts[FLAGS[arg]] = argv[i];
    } else if (arg.startsWith('-')) {
      throw new lib.KeystashError(`Unknown option ${arg}. Run "keystash help".`);
    } else args.push(arg);
  }
  return { opts, args };
}

const COMMANDS = {
  init: lib.initCommand,
  check: lib.checkCommand,
  login: lib.loginCommand,
  logout: lib.logoutCommand,
  whoami: lib.whoamiCommand,
  projects: lib.projectsCommand,
  push: lib.pushCommand,
  pull: lib.pullCommand,
};

(async () => {
  const [command, ...rest] = process.argv.slice(2);
  if (!command || command === 'help' || command === '--help' || command === '-h') {
    console.log(HELP);
    return;
  }
  const run = COMMANDS[command];
  if (!run) throw new lib.KeystashError(`Unknown command "${command}". Run "keystash help".`);
  const { opts, args } = parse(rest);
  await run(opts, args);
})().catch((error) => {
  console.error(`keystash: ${error.message}`);
  process.exit(1);
});
