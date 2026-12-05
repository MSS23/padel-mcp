// Date handling west of Greenwich: 'YYYY-MM-DD' must not be parsed as UTC midnight.
process.env.TZ = 'America/New_York';
import { connectClient, jsonBlock, text } from './helpers.mjs';
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

const client = await connectClient();

test('get_weekly_availability starts on start_date with the right weekday', async () => {
  const r = await client.callTool({
    name: 'get_weekly_availability',
    arguments: { venue_id: 'london-chiswick', start_date: '2099-12-07', num_days: 2, include_weather: false },
  });
  const j = jsonBlock(r);
  assert.deepEqual(j.daily_availability.map((d) => [d.date, d.day_name]), [['2099-12-07', 'Mon'], ['2099-12-08', 'Tue']]);
  assert.equal(j.period.end, '2099-12-08');
});

test('get_weekly_availability shows the venue name for a venue_id', async () => {
  const r = await client.callTool({
    name: 'get_weekly_availability',
    arguments: { venue_id: 'london-chiswick', start_date: '2099-12-07', num_days: 1, include_weather: false },
  });
  assert.notEqual(jsonBlock(r).venue_name, 'london-chiswick');
});

test('quick_search presets', async (t) => {
  // Saturday 2026-12-05 10:00 local
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-05T10:00:00') });
  t.after(() => mock.timers.reset());
  const run = async (preset) => {
    const r = await client.callTool({ name: 'quick_search', arguments: { preset, location: '51.4927,-0.2661' } });
    assert.ok(!r.isError, text(r));
    return jsonBlock(r).dates;
  };
  assert.deepEqual(await run('weekend'), ['2026-12-05', '2026-12-06'], 'on Saturday, "this weekend" is today + tomorrow');
  const week = await run('next_week');
  assert.equal(week[0], '2026-12-07', 'next_week starts on Monday');
  assert.equal(week.length, 7);
  assert.equal(week[6], '2026-12-13');
});
