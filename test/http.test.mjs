import { home } from './helpers.mjs';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const port = 4000 + Math.floor(Math.random() * 900);
const server = spawn(process.execPath, ['dist/server.js'], {
  env: { ...process.env, PORT: String(port), HOME: home, USERPROFILE: home },
  stdio: 'ignore',
});
after(() => server.kill());

async function get(path, init) {
  for (let i = 0; i < 50; i++) {
    try {
      return await fetch(`http://127.0.0.1:${port}${path}`, init);
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  throw new Error('server did not start');
}

test('405 on /mcp says which method is allowed', async () => {
  for (const method of ['GET', 'DELETE']) {
    const res = await get('/mcp', { method });
    assert.equal(res.status, 405);
    assert.equal(res.headers.get('allow'), 'POST');
  }
});
