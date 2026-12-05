# Changelog

## Unreleased

### Fixed

- Dates west of Greenwich: `get_weekly_availability` and `quick_search` (`next_week`, day names) parsed `YYYY-MM-DD` as UTC midnight, so in e.g. US time zones every day was shifted back by one and weekday names were wrong. Added `src/utils/dates.ts` (local-date helpers).
- `quick_search` `weekend` on a Saturday returned next weekend instead of today and tomorrow; on a Sunday it now returns today only.
- `get_weekly_availability` with a `venue_id` showed the ID instead of the venue name.

### Added

- `npm run test:unit` (`node:test`, `test/*.test.mjs`); `npm test` now runs it between `build:server` and the smoke test.
