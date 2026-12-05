# Changelog

## Unreleased

### Restored

- `get_peak_hours` is back, with the fix for its inverted labels: the hours with the fewest free courts are now "peak (busy)" and the hours with the most are "off-peak". 16 tools.

### Breaking: tools removed (20 tools are now 15)

| Old call | New call |
|---|---|
| `search_by_duration({ location, date, duration_minutes, time_start, time_end, max_price })` | `find_available_games({ location, date, duration, preferred_time_start, preferred_time_end, max_price })` |
| `find_cheapest_time({ location, date, time_start, time_end, ... })` | `find_available_games({ location, date, preferred_time_start, preferred_time_end, sort: "price" })`. `min_duration_minutes` is gone: use an exact `duration`, or leave it out. |
| `compare_prices({ location, date, time_start, time_end })` | `find_available_games({ ..., sort: "price" })`. Each venue's cheapest price per hour is in the venue list (text) and in `structuredContent.venues[].min_price_per_hour`. |
| `get_weekly_availability({ location, start_date, num_days })` | `quick_search({ preset: "weekend" \| "next_week" })`, or one `find_available_games` call per date. For one venue, call `check_availability` per date. |
| `get_peak_hours({ venue_id })` | No replacement. `check_availability` lists a venue's open slots by time. |

### Breaking: search output

- `find_available_games`, `quick_search` and `check_availability` no longer put a ```` ```json ```` block in their text. Read `structuredContent` instead: `{ search, total_found, venues[], slots[] }`, declared with an `outputSchema`.
- A slot is now an option: one venue, date, start, end and price, with a `courts` array of every free court at that time. Times are `HH:mm` plus a separate `date`. `max_results` counts options. `calendar_link` and long weather fields were dropped. Weather is `{ temp_c, condition, rain_pct, playable }`.
- The text lists venues and the first 10 options, one line each.
- `quick_search.max_results` now caps results across all dates, not per date.
- `quick_search` with no location and no saved default returns `isError: true`.

### Changed

- The HTML widgets (slot cards, the favourite confirmation, the `book_court` checkout) are attached only for clients that render them. That means Goose or an MCP-UI host by client name, or ChatGPT/OpenAI. MCP Apps hosts get no widget: the server registers no `ui://` resource. Over stateless HTTP the server checks the `User-Agent` header. Other clients get text only. Without a widget client, `book_court` replies with text saying that it needs one.
- Shorter tool descriptions and server instructions.
- `find_available_games` gained `duration`, `max_price` and `sort` (`time`, `price`, `distance`).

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
- `engines.node` set to `>=22.12.0` (Vite 8 needs 20.19+, Node 20 is end-of-life, and `node --test` globs need 21+).

### Fixed

- Dates west of Greenwich: `quick_search` (`next_week`, day names) parsed `YYYY-MM-DD` as UTC midnight, so in e.g. US time zones every day was shifted back by one and weekday names were wrong. Added `src/utils/dates.ts` (local-date helpers).
- `quick_search` `weekend` on a Saturday returned next weekend instead of today and tomorrow; on a Sunday it now returns today only.
- Past dates returned bookable simulated slots in every search tool; the mock source now returns none.
- `findNearbyVenues` cache key ignored `maxResults`, so a single-venue lookup made `find_available_games` / `find_nearby_courts` return a single venue for the next hour. The key also rounded coordinates to 2 dp, so a nearby caller got the first caller's distances; it now uses 4 dp.
- A time window that crosses midnight (e.g. `22:00`-`01:00`) matched nothing; it now wraps in every tool that filters by start time (search tools, `check_availability`, favourites quick check, alerts).
- A venue exactly at the search point reported `distance_km: undefined` instead of `0`.
- Per-slot weather looked up the slot's UTC hour in Open-Meteo's venue-local forecast, so during BST every slot showed the previous hour's weather. Slot times are now matched by wall clock (or shifted by the forecast's `utc_offset_seconds` when they carry an offset).
- A failed or hanging Open-Meteo call was retried for every slot with no timeout. The fetch now times out after 5 s and a failure is cached for 2 minutes.
- Every weather code from 65 up was marked "severe weather" by a `>= 65` check, including 80-81 (slight and moderate rain showers). Only heavy or freezing rain, snow, violent showers and thunderstorms are severe now.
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
- Saving alerts or favourites on Windows failed with EPERM when another process had the file open. The rename now retries for about 1 s, and the temp file is removed if it still fails.
- A null hourly value from Open-Meteo made the whole search fail `outputSchema` validation. That slot now has no weather.
- `check_availability` showed a distance that an earlier search had written onto cached slots. Searches now copy slots instead of changing the cached ones.

### Added

- `npm run test:unit` (`node:test`, `test/*.test.mjs`); `npm test` now runs it between `build:server` and the smoke test.
