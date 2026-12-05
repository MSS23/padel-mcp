import { home, stubFetch, blockFetch, localDate } from './helpers.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, readdirSync, rmSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { alerts, createAlert, checkAllAlerts, getActiveAlerts } from '../dist/services/alerts.js';
import { preferences } from '../dist/services/preferences.js';

const dir = join(home, '.padel-finder');
const alertsFile = join(dir, 'alerts.json');
const prefsFile = join(dir, 'preferences.json');
const readAlerts = () => JSON.parse(readFileSync(alertsFile, 'utf-8')).alerts;
const tomorrow = localDate(1);
const base = { venue_id: 'london-chiswick', venue_name: 'Chiswick', date: tomorrow, notification_method: 'callback' };

beforeEach(() => {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  blockFetch();
});

test('another process marking an alert triggered is not overwritten by a stale in-memory copy', async () => {
  const a = await createAlert({ ...base, time_start: '06:00', time_end: '22:00' });
  // e.g. `--check-alerts` from cron fires it
  const onDisk = JSON.parse(readFileSync(alertsFile, 'utf-8'));
  onDisk.alerts[0].triggered = true;
  writeFileSync(alertsFile, JSON.stringify(onDisk));

  assert.equal((await getActiveAlerts()).length, 0, 'triggered alert must not be active again');
  await createAlert({ ...base, time_start: '07:00', time_end: '22:00' });
  assert.equal(readAlerts().find((x) => x.id === a.id).triggered, true, 'stale copy re-armed a fired alert');
});

test('a corrupt alerts file is backed up, not silently overwritten', async () => {
  writeFileSync(alertsFile, '{"alerts": [ truncated');
  await createAlert({ ...base, time_start: '06:00', time_end: '22:00' });
  const backups = readdirSync(dir).filter((f) => f.startsWith('alerts.json.corrupt'));
  assert.equal(backups.length, 1);
  assert.equal(readFileSync(join(dir, backups[0]), 'utf-8'), '{"alerts": [ truncated');
  assert.equal(readAlerts().length, 1);
});

test('concurrent creates in one process are all saved', async () => {
  await Promise.all(['06:00', '07:00', '08:00', '09:00'].map((t) => createAlert({ ...base, time_start: t, time_end: '22:00' })));
  assert.equal(readAlerts().length, 4);
});

test('an alert with a different end time or webhook is not deduped into an existing one', async () => {
  const a = await createAlert({ ...base, time_start: '18:00', time_end: '19:00' });
  const b = await createAlert({ ...base, time_start: '18:00', time_end: '22:00' });
  const c = await createAlert({ ...base, time_start: '18:00', time_end: '22:00', notification_method: 'webhook', webhook_url: 'https://example.test/h' });
  assert.equal(new Set([a.id, b.id, c.id]).size, 3);
  const again = await createAlert({ ...base, time_start: '18:00', time_end: '19:00' });
  assert.equal(again.id, a.id, 'an identical alert is still deduped');
});

test('a failed webhook (non-2xx or network error) leaves the alert armed; success fires it once', async () => {
  const a = await createAlert({ ...base, time_start: '06:00', time_end: '22:00', notification_method: 'webhook', webhook_url: 'https://example.test/h' });

  stubFetch(() => new Response('nope', { status: 500 }));
  let [r] = await checkAllAlerts();
  assert.equal(r.notified, false);
  assert.equal(readAlerts()[0].triggered, false);

  stubFetch(() => { throw new TypeError('fetch failed'); });
  [r] = await checkAllAlerts();
  assert.equal(r.notified, false);
  assert.equal(readAlerts()[0].triggered, false);

  const calls = stubFetch(() => new Response('ok', { status: 200 }));
  [r] = await checkAllAlerts();
  assert.equal(r.notified, true);
  assert.equal(readAlerts()[0].triggered, true);
  assert.ok(calls[0].init.signal instanceof AbortSignal, 'webhook needs a timeout');

  assert.equal((await checkAllAlerts()).length, 0, 'fires once');
  assert.equal(calls.length, 1);
  assert.equal((await alerts.checkAlert({ ...a, triggered: false })).notified, false, 'a stale caller copy must not fire it again');
  assert.equal(calls.length, 1);
});

test('preferences: a favourite saved by another process survives a later write', async () => {
  await preferences.addFavorite({ venue_id: 'a', venue_name: 'A' });
  const onDisk = JSON.parse(readFileSync(prefsFile, 'utf-8'));
  onDisk.favorites.push({ venue_id: 'b', venue_name: 'B', added_at: new Date().toISOString() });
  writeFileSync(prefsFile, JSON.stringify(onDisk));

  await preferences.setDefaultLocation('Chiswick');
  const saved = JSON.parse(readFileSync(prefsFile, 'utf-8'));
  assert.deepEqual(saved.favorites.map((f) => f.venue_id), ['a', 'b']);
  assert.equal(saved.default_location, 'Chiswick');
});

test('preferences: a corrupt file is backed up', async () => {
  writeFileSync(prefsFile, 'not json');
  await preferences.addFavorite({ venue_id: 'a', venue_name: 'A' });
  assert.equal(readdirSync(dir).filter((f) => f.startsWith('preferences.json.corrupt')).length, 1);
});
