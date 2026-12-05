// Date handling west of Greenwich: 'YYYY-MM-DD' must not be parsed as UTC midnight.
process.env.TZ = 'America/New_York';
import { connectClient, text } from './helpers.mjs';
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

const client = await connectClient();

test('quick_search presets', async (t) => {
  // Saturday 2026-12-05 10:00 local
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-05T10:00:00') });
  t.after(() => mock.timers.reset());
  const run = async (preset) => {
    const r = await client.callTool({ name: 'quick_search', arguments: { preset, location: '51.4927,-0.2661' } });
    assert.ok(!r.isError, text(r));
    return r.structuredContent.search.dates;
  };
  assert.deepEqual(await run('weekend'), ['2026-12-05', '2026-12-06'], 'on Saturday, "this weekend" is today + tomorrow');
  const week = await run('next_week');
  assert.equal(week[0], '2026-12-07', 'next_week starts on Monday');
  assert.equal(week.length, 7);
  assert.equal(week[6], '2026-12-13');
});
