import { connectClient, jsonBlock } from './helpers.mjs';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { setCourtDataSource, mockCourtDataSource } from '../dist/services/playtomic.js';

after(() => setCourtDataSource(mockCourtDataSource));

const slot = (hour, court) => ({
  venue_id: 'v', venue_name: 'V', court_name: `Court ${court}`, court_id: `v-${court}`,
  start_time: `2099-01-01T${hour}:00:00`, end_time: `2099-01-01T${hour}:59:00`,
  duration_minutes: 60, price: 20, currency: '£', available: true,
});

test('peak (busy) hours are the ones with the fewest free courts', async () => {
  setCourtDataSource({
    ...mockCourtDataSource,
    async getAvailability() {
      return [
        ...[1, 2, 3, 4].map((c) => slot('07', c)), // quiet: 4 courts free
        ...[1, 2, 3].map((c) => slot('12', c)),
        slot('19', 1), // busy: 1 court free
      ];
    },
  });
  const client = await connectClient();
  const r = await client.callTool({ name: 'get_peak_hours', arguments: { venue_id: 'v', sample_date: '2099-01-01' } });
  const { summary } = jsonBlock(r);
  assert.deepEqual(summary.peak_hours, ['19:00']);
  assert.ok(summary.off_peak_hours.includes('07:00'));
  assert.ok(!summary.off_peak_hours.includes('19:00'));
});
