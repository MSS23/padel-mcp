// Server in London during BST; Open-Meteo (timezone=auto) answers in venue-local hours.
process.env.TZ = 'Europe/London';
import { stubFetch, jsonResponse } from './helpers.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getWeatherForSlot, getDailyWeatherSummary } from '../dist/services/weather.js';

let n = 0;
const coords = () => ({ latitude: 50 + ++n / 10, longitude: -1 }); // fresh cache key per test

function forecast(date, overrides = {}) {
  const hours = Array.from({ length: 24 }, (_, h) => h);
  return {
    utc_offset_seconds: 3600,
    hourly: {
      time: hours.map((h) => `${date}T${String(h).padStart(2, '0')}:00`),
      temperature_2m: hours.map((h) => h),
      apparent_temperature: hours.map((h) => h),
      relative_humidity_2m: hours.map(() => 50),
      precipitation_probability: hours.map(() => 0),
      weathercode: hours.map(() => 3),
      windspeed_10m: hours.map(() => 5),
      ...overrides,
    },
  };
}

test('slot weather uses the slot wall-clock hour, not its UTC hour', async () => {
  stubFetch(() => jsonResponse(forecast('2099-07-01')));
  const w = await getWeatherForSlot(coords(), '2099-07-01T18:00:00');
  assert.equal(w.temperature_c, 18);
});

test('a slot with an explicit offset maps to venue-local time', async () => {
  stubFetch(() => jsonResponse(forecast('2099-07-01')));
  const w = await getWeatherForSlot(coords(), '2099-07-01T17:00:00Z'); // 18:00 at UTC+1
  assert.equal(w.temperature_c, 18);
});

test('a failed forecast is not refetched for every slot', async () => {
  const calls = stubFetch(() => { throw new Error('down'); });
  const c = coords();
  for (const h of ['18', '19', '20']) assert.equal(await getWeatherForSlot(c, `2099-07-01T${h}:00:00`), null);
  assert.equal(calls.length, 1);
});

test('forecast fetch has a timeout', async () => {
  const calls = stubFetch(() => jsonResponse(forecast('2099-07-01')));
  await getWeatherForSlot(coords(), '2099-07-01T18:00:00');
  assert.ok(calls[0].init?.signal instanceof AbortSignal);
});

test('slight rain showers are not "severe weather"', async () => {
  stubFetch(() => jsonResponse(forecast('2099-07-01', { weathercode: Array(24).fill(80) })));
  const w = await getWeatherForSlot(coords(), '2099-07-01T18:00:00');
  assert.equal(w.is_playable, true);
});

test('thunderstorms and heavy rain are still unplayable', async () => {
  for (const code of [65, 82, 95]) {
    stubFetch(() => jsonResponse(forecast('2099-07-01', { weathercode: Array(24).fill(code) })));
    assert.equal((await getWeatherForSlot(coords(), '2099-07-01T18:00:00')).is_playable, false, `code ${code}`);
  }
});

test('daily summary condition comes from the middle of the daytime hours', async () => {
  const codes = Array(24).fill(3);
  codes[6] = 95; // 06:00 thunderstorm
  codes[14] = 0; // 14:00 clear: middle of 08:00-20:00
  stubFetch(() => jsonResponse(forecast('2099-07-01', { weathercode: codes })));
  const s = await getDailyWeatherSummary(coords(), '2099-07-01');
  assert.equal(s.condition, 'Clear sky');
});

test('null hourly values give no weather instead of bad numbers', async () => {
  stubFetch(() => jsonResponse(forecast('2099-07-01', { precipitation_probability: Array(24).fill(null) })));
  assert.equal(await getWeatherForSlot(coords(), '2099-07-01T18:00:00'), null);
});
