# Changelog

## Unreleased

### Fixed

- Dates west of Greenwich: `get_weekly_availability` and `quick_search` (`next_week`, day names) parsed `YYYY-MM-DD` as UTC midnight, so in e.g. US time zones every day was shifted back by one and weekday names were wrong. Added `src/utils/dates.ts` (local-date helpers).
- `quick_search` `weekend` on a Saturday returned next weekend instead of today and tomorrow; on a Sunday it now returns today only.
- `get_weekly_availability` with a `venue_id` showed the ID instead of the venue name.
- Past dates returned bookable simulated slots in every search tool; the mock source now returns none.
- `findNearbyVenues` cache key ignored `maxResults`, so `get_weekly_availability` (which asks for 1 venue) made `find_available_games` / `find_nearby_courts` return a single venue for the next hour. The key also rounded coordinates to 2 dp, so a nearby caller got the first caller's distances; it now uses 4 dp.
- A time window that crosses midnight (e.g. `22:00`-`01:00`) matched nothing; it now wraps (search tools and weekly view).
- A venue exactly at the search point reported `distance_km: undefined` instead of `0`.
- Per-slot weather looked up the slot's UTC hour in Open-Meteo's venue-local forecast, so during BST every slot showed the previous hour's weather. Slot times are now matched by wall clock (or shifted by the forecast's `utc_offset_seconds` when they carry an offset).
- A failed or hanging Open-Meteo call was retried for every slot with no timeout. The fetch now times out after 5 s and a failure is cached for 2 minutes.
- Weather codes 66-86 (including "Slight rain showers") were all marked "severe weather" by a `>= 65` check; only heavy/freezing rain, snow, violent showers and thunderstorms are now.
- The weekly view's daily condition was read from about 06:00 instead of the middle of the daytime hours (wrong array index).
- Google Calendar links converted venue-local slot times through the server's time zone, so a server outside the UK (or on UTC during BST) shifted the event. Times without an offset are now sent as floating local times.

### Added

- `npm run test:unit` (`node:test`, `test/*.test.mjs`); `npm test` now runs it between `build:server` and the smoke test.
