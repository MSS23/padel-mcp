# Changelog

## Unreleased

### Dependencies
- `npm audit fix`: clears the cross-spawn (critical), body-parser (high) and @hono/node-server advisories. `npm audit` now reports 0 vulnerabilities.
- `@modelcontextprotocol/sdk` 1.32.2.
- vite 5 to 8. `vite.widgets.config.ts` drops `minify: 'esbuild'` (Vite 8 no longer ships esbuild) and uses `import.meta.dirname`.
- zod 3 to 4. No schema changes needed.
- preact 10 to 11, preact-render-to-string 6.8.
- TypeScript 5 to 7. `tsconfig.json` now sets `"types": ["node"]`.
- `@types/node` 22.
- Removed `@mcp-ui/server`: nothing imported it.

### Tooling
- GitHub Actions CI (`.github/workflows/ci.yml`): typecheck, test and widget build on Node 22 for pushes to `main` and pull requests.
- `engines.node` set to `^20.19.0 || >=22.12.0` (Vite 8's minimum).

### Fixed

- Dates west of Greenwich: `get_weekly_availability` and `quick_search` (`next_week`, day names) parsed `YYYY-MM-DD` as UTC midnight, so in e.g. US time zones every day was shifted back by one and weekday names were wrong. Added `src/utils/dates.ts` (local-date helpers).
- `quick_search` `weekend` on a Saturday returned next weekend instead of today and tomorrow; on a Sunday it now returns today only.
- `get_weekly_availability` with a `venue_id` showed the ID instead of the venue name.
- Past dates returned bookable simulated slots in every search tool; the mock source now returns none.
- `findNearbyVenues` cache key ignored `maxResults`, so `get_weekly_availability` (which asks for 1 venue) made `find_available_games` / `find_nearby_courts` return a single venue for the next hour. The key also rounded coordinates to 2 dp, so a nearby caller got the first caller's distances; it now uses 4 dp.
- A time window that crosses midnight (e.g. `22:00`-`01:00`) matched nothing; it now wraps in every tool that filters by start time (search tools, `check_availability`, favourites quick check, weekly view, alerts).
- A venue exactly at the search point reported `distance_km: undefined` instead of `0`.
- Per-slot weather looked up the slot's UTC hour in Open-Meteo's venue-local forecast, so during BST every slot showed the previous hour's weather. Slot times are now matched by wall clock (or shifted by the forecast's `utc_offset_seconds` when they carry an offset).
- A failed or hanging Open-Meteo call was retried for every slot with no timeout. The fetch now times out after 5 s and a failure is cached for 2 minutes.
- Every weather code from 65 up was marked "severe weather" by a `>= 65` check, including 80-81 (slight and moderate rain showers). Only heavy or freezing rain, snow, violent showers and thunderstorms are severe now.
- The weekly view's daily condition was read from about 06:00 instead of the middle of the daytime hours (wrong array index).
- Google Calendar links converted venue-local slot times through the server's time zone, so a server outside the UK (or on UTC during BST) shifted the event. Times without an offset are now sent as floating local times.
- Alerts and preferences were read from disk once per process and then written back from memory. A `--check-alerts` run that fired an alert was undone by the next write from a running server, so the alert fired again; favourites saved by another server process were dropped. Every read now hits disk and writes are read-modify-write (`src/utils/json-store.ts`).
- A corrupt `alerts.json` / `preferences.json` was treated as empty and overwritten on the next save. It is now moved to `<file>.corrupt-<timestamp>` first.
- JSON files are written atomically (temp file + rename) and writes within one process are serialised.
- A failed webhook (non-2xx, network error) or log write still marked the alert triggered, so it was never delivered. Delivery failures now leave the alert armed for the next check, and the webhook has a 10 s timeout so `--check-alerts` cannot hang.
- An alert is re-read under the file lock before it fires, so a stale copy cannot fire it twice.
- Alert de-duplication ignored the end time and delivery method: a second alert with a wider window or a webhook silently returned the first one.
- Nominatim's 1 request/second limit was not enforced; concurrent lookups (e.g. several HTTP clients) fired at once. Requests are now spaced 1 s apart per process.
- The geocoding cache key kept repeated inner whitespace, so `"Padel Town,  UK"` and `"padel town, uk"` were separate lookups.
- HTTP `405` on `/mcp` (GET, DELETE, ...) had no `Allow` header, which RFC 9110 requires; it now sends `Allow: POST`.
- `get_peak_hours` labelled the hours with the most free courts as "peak (busy)" and the fewest as "off-peak". Busy is now measured as fewer free courts than the quietest hour.

### Added

- `npm run test:unit` (`node:test`, `test/*.test.mjs`); `npm test` now runs it between `build:server` and the smoke test.
