'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { parseEnv, formatEnv } = require('../lib/env-file.js');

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
