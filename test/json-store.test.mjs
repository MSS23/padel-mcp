import { home } from './helpers.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { writeJsonAtomic, renameRetry } from '../dist/utils/json-store.js';

test('rename retries a transient EPERM (Windows: target open by another process)', async () => {
  let n = 0;
  const flaky = async () => { if (++n < 3) throw Object.assign(new Error('busy'), { code: 'EPERM' }); };
  await renameRetry('a', 'b', flaky);
  assert.equal(n, 3);
});

test('a rename that keeps failing removes the temp file and rethrows', async () => {
  const path = join(home, 'store-fail.json');
  const fail = async () => { throw Object.assign(new Error('nope'), { code: 'EACCES' }); };
  await assert.rejects(writeJsonAtomic(path, { a: 1 }, fail), /nope/);
  assert.ok(!readdirSync(home).some((f) => f.startsWith('store-fail.json.') && f.endsWith('.tmp')));
});

test('writeJsonAtomic writes the file', async () => {
  const path = join(home, 'store-ok.json');
  await writeJsonAtomic(path, { a: 1 });
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf-8')), { a: 1 });
});
