// Shared test setup. Import this FIRST: it points HOME at a temp dir before any
// dist/ module reads homedir(), and blocks real network access.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const home = mkdtempSync(join(tmpdir(), 'padel-unit-'));
process.env.HOME = home;
process.env.USERPROFILE = home;

const realFetch = globalThis.fetch;
// Default: any fetch fails fast. Tests that need responses install their own stub.
export function blockFetch() {
  globalThis.fetch = async (url) => {
    if (String(url).startsWith('http://127.0.0.1')) return realFetch(url);
    throw new Error(`network disabled in tests: ${url}`);
  };
}
blockFetch();

export function stubFetch(fn) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init, at: Date.now() });
    return fn(String(url), init, calls.length);
  };
  return calls;
}

export const jsonResponse = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** In-memory MCP client connected to a fresh createPadelServer(). */
export async function connectClient() {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { InMemoryTransport } = await import('@modelcontextprotocol/sdk/inMemory.js');
  const { createPadelServer } = await import('../dist/tools/index.js');
  const [a, b] = InMemoryTransport.createLinkedPair();
  const server = createPadelServer();
  await server.connect(a);
  const client = new Client({ name: 'unit', version: '0.0.0' });
  await client.connect(b);
  return client;
}

export const text = (r) => r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
export const jsonBlock = (r) => JSON.parse(text(r).match(/```json\n([\s\S]*?)\n```/)[1]);

/** Local YYYY-MM-DD `days` from today. */
export const localDate = (days = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString('en-CA');
};
