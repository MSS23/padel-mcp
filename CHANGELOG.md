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

### Added

- `npm run test:unit` (`node:test`, `test/*.test.mjs`); `npm test` now runs it between `build:server` and the smoke test.
