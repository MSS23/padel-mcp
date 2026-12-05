/**
 * Small JSON file store for ~/.padel-finder. Every read hits disk, because the stdio
 * server, the HTTP server and `--check-alerts` can all write the same file. Writes are
 * atomic (temp file + rename) and serialised per file within this process.
 */

import { readFile, writeFile, rename, mkdir } from 'fs/promises';
import { dirname } from 'path';

/** Read JSON; a missing file gives `fallback()`, a corrupt one is moved aside first. */
export async function readJson<T>(path: string, fallback: () => T): Promise<T> {
  let text: string;
  try {
    text = await readFile(path, 'utf-8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return fallback();
    throw error;
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    const backup = `${path}.corrupt-${Date.now()}`;
    await rename(path, backup);
    console.error(`${path} was not valid JSON; moved it to ${backup} and started fresh.`);
    return fallback();
  }
}

export async function writeJsonAtomic(path: string, data: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2));
  await rename(tmp, path);
}

const queues = new Map<string, Promise<unknown>>();

/**
 * Read-modify-write under a per-file in-process lock. `fn` mutates the data; it is
 * written back only if `fn` does not throw.
 * shortcut: no cross-process lock, so two processes writing in the same instant can still
 * lose one update; add a lock file if that ever matters.
 */
export function updateJson<T, R>(path: string, fallback: () => T, fn: (data: T) => R | Promise<R>): Promise<R> {
  const run = (queues.get(path) ?? Promise.resolve()).then(async () => {
    const data = await readJson(path, fallback);
    const result = await fn(data);
    await writeJsonAtomic(path, data);
    return result;
  });
  queues.set(path, run.catch(() => {}));
  return run;
}
