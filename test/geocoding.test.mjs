import { stubFetch, jsonResponse } from './helpers.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { geocodeAddress, reverseGeocode } from '../dist/services/geocoding.js';

const hit = () => jsonResponse([{ lat: '51.5', lon: '-0.1', display_name: 'X' }]);

test('Nominatim requests are spaced at least 1 s apart (usage policy)', async () => {
  const calls = stubFetch((url) => (url.includes('/reverse') ? jsonResponse({ display_name: 'X' }) : hit()));
  await Promise.all([geocodeAddress('Place One'), geocodeAddress('Place Two'), reverseGeocode({ latitude: 1, longitude: 2 })]);
  assert.equal(calls.length, 3);
  const at = calls.map((c) => c.at).sort((a, b) => a - b);
  for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] >= 990, `gap ${at[i] - at[i - 1]} ms`);
});

test('cache key ignores case and repeated whitespace', async () => {
  const calls = stubFetch(hit);
  await geocodeAddress('Padel Town,  UK');
  await geocodeAddress('  padel town, uk ');
  assert.equal(calls.length, 1);
});
