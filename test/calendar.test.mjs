// Server time zone must not move the calendar event.
process.env.TZ = 'America/New_York';
import './helpers.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateSlotCalendarLink } from '../dist/utils/calendar.js';

const dates = (start, end) =>
  new URL(generateSlotCalendarLink({ venueName: 'V', startTime: start, endTime: end })).searchParams.get('dates');

test('slot times without an offset stay at the venue wall clock', () => {
  assert.equal(dates('2099-07-01T18:00:00', '2099-07-01T19:30:00'), '20990701T180000/20990701T193000');
});

test('times with an offset are converted to UTC', () => {
  assert.equal(dates('2099-07-01T18:00:00+01:00', '2099-07-01T19:30:00+01:00'), '20990701T170000Z/20990701T183000Z');
});
