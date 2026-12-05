import { localDate } from './helpers.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findAvailableGames, findNearbyVenues, checkVenueAvailability } from '../dist/services/playtomic.js';

const chiswick = { latitude: 51.4927, longitude: -0.2661 };

test('past dates have no bookable slots', async () => {
  assert.equal((await checkVenueAvailability('london-chiswick', localDate(-1))).length, 0);
  assert.equal((await findAvailableGames(chiswick, '2020-01-01')).length, 0);
  assert.ok((await checkVenueAvailability('london-chiswick', localDate(1))).length > 0);
});

test('venue cache is keyed by maxResults too', async () => {
  const p = { latitude: 51.5, longitude: -0.2 };
  assert.equal((await findNearbyVenues(p, 10, 1)).length, 1);
  assert.ok((await findNearbyVenues(p, 10, 20)).length > 1, 'a 1-venue lookup must not cap a later 20-venue search');
});

test('a time window crossing midnight matches late slots', async () => {
  const slots = await findAvailableGames(chiswick, localDate(1), '22:00', '01:00');
  assert.ok(slots.length > 0, 'expected 22:00 slots for 22:00-01:00');
  assert.ok(slots.every((s) => s.start_time.slice(11, 16) >= '22:00'));
});

test('check_availability also wraps a midnight-crossing window', async () => {
  const { connectClient, text } = await import('./helpers.mjs');
  const client = await connectClient();
  const r = await client.callTool({
    name: 'check_availability',
    arguments: { venue_id: 'london-chiswick', date: localDate(1), start_time: '22:00', end_time: '01:00', include_weather: false },
  });
  assert.match(text(r), /22:00/);
  assert.doesNotMatch(text(r), /No available slots/);
});

test('distance 0 is reported as 0, not missing', async () => {
  const [v] = await findNearbyVenues({ latitude: 51.4927, longitude: -0.2674 }, 1, 50);
  const venues = await findNearbyVenues(v.coordinates, 1, 50);
  assert.equal(venues.find((x) => x.id === v.id).distance_km, 0);
});

test('cached venue distances belong to the caller, not a nearby earlier caller', async () => {
  const a = await findNearbyVenues({ latitude: 51.4930, longitude: -0.2740 }, 5, 50);
  const b = await findNearbyVenues({ latitude: 51.4930, longitude: -0.2660 }, 5, 50); // ~550 m east, same 2-dp cell
  const id = a[0].id;
  assert.notEqual(a.find((v) => v.id === id).distance_km, b.find((v) => v.id === id).distance_km);
});

test('a search does not write its distance onto cached venue slots', async () => {
  await findAvailableGames({ latitude: 51.6, longitude: -0.1 }, localDate(2), undefined, undefined, 50);
  const slots = await checkVenueAvailability('london-chiswick', localDate(2));
  assert.ok(slots.length > 0);
  assert.ok(slots.every((s) => s.distance_km === undefined), 'cached slots must not carry a search distance');
});
