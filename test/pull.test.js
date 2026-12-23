'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const test = require('node:test');
const { planPull, resolveEnvironment } = require('../lib/pull.js');

const ALL = ['development', 'staging', 'production'];
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'keystash-'));

test('short names map to stored environments, exact names win', () => {
  assert.equal(resolveEnvironment('prod', ALL), 'production');
  assert.equal(resolveEnvironment('LOCAL', ALL), 'development');
  assert.equal(resolveEnvironment('local', ['local', 'development']), 'local');
  assert.throws(() => resolveEnvironment('qa', ALL), /no values for "qa"/);
});

test('each environment goes to its own file', () => {
  const cwd = tmp();
  const plan = (opts, args, available = ALL) => planPull(opts, args, available, cwd).map((p) => `${p.environment}:${p.file}`);
  assert.deepEqual(plan({}, ['local']), ['development:.env']);
  assert.deepEqual(plan({}, []), ['development:.env']);
  assert.deepEqual(plan({ all: true }, []), ['development:.env', 'staging:.env.staging', 'production:.env.production']);
  assert.deepEqual(plan({}, ['.env.production']), ['production:.env.production']);
  assert.deepEqual(plan({ env: 'prod' }, ['my.env']), ['production:my.env']);
  assert.throws(() => plan({}, ['.env', 'prod', 'staging']), /one environment/);
  assert.throws(() => plan({ all: true }, [], ['../../evil']), /which file/);
});

function serve(values, { signature } = {}) {
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const send = (status, body) => { res.writeHead(status); res.end(JSON.stringify(body)); };
      const body = raw ? JSON.parse(raw) : {};
      if (req.url === '/auth/token') return send(200, { user: { email: 'a@b.c' }, accessToken: 't', refreshToken: 'r', expiresAt: null });
      if (req.headers.authorization !== 'Bearer t') return send(401, { error: 'no' });
      if (req.url === '/projects') return send(200, { projects: [{ id: 'p1', name: 'My-API' }] });
      if (req.url === '/projects/p1/secrets') return send(200, { secrets: values.map((v) => ({ ...v, latestVersion: 1 })) });
      if (req.url === '/projects/p1/secrets/pull') {
        if (signature && body.signature !== signature) return send(403, { error: 'Enter the project access signature to pull these values' });
        return send(200, { items: values.filter((v) => body.environments.includes(v.environment)), failed: [] });
      }
      return send(404, { error: 'Endpoint not found' });
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function run(server, cwd, args) {
  const env = { PATH: process.env.PATH, HOME: cwd, KEYSTASH_HOME: path.join(cwd, 'home'), KEYSTASH_API: `http://127.0.0.1:${server.address().port}`, KEYSTASH_EMAIL: 'a@b.c', KEYSTASH_PASSWORD: 'x' };
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(__dirname, '../bin/keystash.js'), ...args], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('close', (code) => resolve({ code, out }));
  });
}

test('pull writes files, protects local edits and never prints values', async (t) => {
  const server = await serve([
    { environment: 'production', name: 'DB', value: 'prod-secret' },
    { environment: 'production', name: 'bad\nname', value: 'x' },
    { environment: 'development', name: 'DB', value: 'dev-secret' },
  ]);
  t.after(() => server.close());
  const cwd = tmp();
  const env = path.join(cwd, '.env.production');

  let result = await run(server, cwd, ['pull', 'prod']);
  assert.equal(result.code, 0, result.out);
  assert.equal(fs.readFileSync(env, 'utf8'), 'DB=prod-secret\n');
  assert.equal(fs.statSync(env).mode & 0o777, 0o600);
  assert.ok(!result.out.includes('prod-secret'));
  assert.match(result.out, /skipped/);

  fs.writeFileSync(env, 'MINE=1\nDB=edited\n');
  result = await run(server, cwd, ['pull', 'prod']);
  assert.equal(result.code, 1);
  assert.equal(fs.readFileSync(env, 'utf8'), 'MINE=1\nDB=edited\n');

  result = await run(server, cwd, ['pull', '--all', '--dry-run']);
  assert.equal(result.code, 0, result.out);
  assert.ok(!fs.existsSync(path.join(cwd, '.env')));

  result = await run(server, cwd, ['pull', '--all', '--force']);
  assert.equal(result.code, 0, result.out);
  assert.equal(fs.readFileSync(env, 'utf8'), 'MINE=1\nDB=prod-secret\n');
  assert.equal(fs.readFileSync(path.join(cwd, '.env'), 'utf8'), 'DB=dev-secret\n');
});

test('members without a signature are told how to give one', async (t) => {
  const server = await serve([{ environment: 'staging', name: 'A', value: '1' }], { signature: 'correct-signature-1' });
  t.after(() => server.close());
  const cwd = tmp();
  const refused = await run(server, cwd, ['pull', 'staging']);
  assert.equal(refused.code, 1);
  assert.match(refused.out, /--signature/);
  assert.equal((await run(server, cwd, ['pull', 'staging', '--signature', 'correct-signature-1'])).code, 0);
});
