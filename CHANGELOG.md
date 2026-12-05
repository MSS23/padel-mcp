# Changelog

## Unreleased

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

- The HTML widgets (slot cards, the favourite confirmation, the `book_court` checkout) are attached only for clients that render them. That means Goose or an MCP-UI host by client name, the MCP Apps UI extension capability, or ChatGPT/OpenAI. Over stateless HTTP the server checks the `User-Agent` header. Other clients get text only. Without a widget client, `book_court` replies with text saying that it needs one.
- Shorter tool descriptions and server instructions.
- `find_available_games` gained `duration`, `max_price` and `sort` (`time`, `price`, `distance`).
