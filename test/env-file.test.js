'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { parseEnv, formatEnv, updateEnv } = require('../lib/env-file.js');

test('parses comments, export, quotes and duplicates', () => {
  const items = parseEnv('# c\nexport A=1\nB="x y"\nC=\'q\'\nD=v # note\nA=2\nbad line\n');
  assert.deepEqual(items, [
    { name: 'A', value: '2' },
    { name: 'B', value: 'x y' },
    { name: 'C', value: 'q' },
    { name: 'D', value: 'v' },
  ]);
});

test('round-trips values that need quoting', () => {
  const items = [{ name: 'A', value: 'plain' }, { name: 'B', value: 'has space "q"\nline' }];
  assert.deepEqual(parseEnv(formatEnv(items)), items);
});

const TRICKY = {
  PLAIN: 'abc', SPACES: 'a b', HASH: 'a#b', JSON: '{"a":"b c"}', PEM: '-----BEGIN-----\nabc\n-----END-----\n',
  BACKSLASH_N: 'a\\nb', APOSTROPHE: "it's \"x\"", MULTILINE_JSON: '{\n  "a": 1\n}', EVERYTHING: 'a\'b`c"d\\e\nf', DOLLAR: 'a$b', URL: 'postgres://u:p@h/db?x=1',
};

test('every kind of value survives being written and read back', () => {
  const items = Object.entries(TRICKY).map(([name, value]) => ({ name, value }));
  assert.deepEqual(parseEnv(formatEnv(items)), items);
});

test('comments, export, duplicates and Windows line endings are read', () => {
  assert.deepEqual(parseEnv('# c\r\nexport A=1 # note\r\nB="x" # note\r\nA=2\r\nC=\r\n'), [
    { name: 'A', value: '2' }, { name: 'B', value: 'x' }, { name: 'C', value: '' },
  ]);
});

test('updating keeps comments, order and local-only names', () => {
  const text = '# mine\nLOCAL=1\n\nexport A=old # why\nEMPTY=';
  assert.equal(
    updateEnv(text, [{ name: 'A', value: 'new' }, { name: 'EMPTY', value: 'x' }, { name: 'B', value: '$& y' }]),
    "# mine\nLOCAL=1\n\nexport A=new # why\nEMPTY=x\nB='$& y'\n",
  );
});
