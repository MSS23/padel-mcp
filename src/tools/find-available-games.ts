/**
 * find_available_games MCP Tool
 *
 * Main search: open slots near a location on one date. Also covers the old
 * search_by_duration (`duration`), find_cheapest_time / compare_prices
 * (`sort: "price"` + the per-venue price roll-up) tools.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { parseLocation } from '../services/geocoding.js';
import { findAvailableGamesFiltered } from '../services/playtomic.js';
import { slotResults, slotResultsOutputSchema } from '../utils/slot-results.js';

export const findAvailableGamesSchema = {
  location: z
    .string()
    .describe('Place name, postcode or "lat,lon"'),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD')
    .optional()
    .describe('YYYY-MM-DD. Defaults to today (server local time).'),
  preferred_time_start: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional()
    .describe('Earliest start time, HH:mm'),
  preferred_time_end: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional()
    .describe('Latest start time, HH:mm'),
  duration: z
    .number()
    .int()
    .optional()
    .describe('Only slots of exactly this many minutes (60, 90 or 120)'),
  max_price: z
    .number()
    .positive()
    .optional()
    .describe('Only slots at or below this price'),
  sort: z
    .enum(['time', 'price', 'distance'])
    .optional()
    .default('time')
    .describe('time (default), price (cheapest first) or distance'),
  max_distance_km: z
    .number()
    .min(1)
    .max(50)
    .optional()
    .default(10)
    .describe('Search radius, 1-50 km (default 10)'),
  max_results: z
    .number()
    .int()
    .min(1)
    .max(50)
    .optional()
    .default(20)
    .describe('Options returned; one option = one venue/time/price, any number of courts (default 20; the text lists the first 10)'),
  include_weather: z
    .boolean()
    .optional()
    .default(true)
    .describe('Add a weather forecast per slot (default true)'),
};

export function registerFindAvailableGames(server: McpServer): void {
  server.registerTool(
    'find_available_games',
    {
      description:
        'Search open court slots near a location on one date. Filter by start-time window, exact duration or max price; sort by time, price or distance. Use sort "price" for the cheapest courts: the venue list shows each venue\'s cheapest price per hour. Returns venue_id, time, price, duration, distance and a demo booking link per slot.',
      inputSchema: findAvailableGamesSchema,
      outputSchema: slotResultsOutputSchema,
    },
    async (
      { location, date: dateArg, preferred_time_start, preferred_time_end, duration, max_price, sort, max_distance_km, max_results, include_weather },
      extra
    ) => {
      const date = dateArg ?? new Date().toLocaleDateString('en-CA'); // en-CA = YYYY-MM-DD, local time
      const maxDistanceKm = max_distance_km ?? 10;
      const sortBy = sort ?? 'time';

      const coords = await parseLocation(location);
      if (!coords) {
        return {
          content: [{ type: 'text' as const, text: `Could not find location: "${location}". Try a different place name, a postcode or "lat,lon".` }],
          isError: true,
        };
      }

      const all = await findAvailableGamesFiltered(coords, date, {
        preferredTimeStart: preferred_time_start,
        preferredTimeEnd: preferred_time_end,
        maxDistanceKm,
        durationMinutes: duration,
        maxPrice: max_price,
        sortBy,
      });

      const window = preferred_time_start || preferred_time_end ? ` ${preferred_time_start ?? '00:00'}-${preferred_time_end ?? '23:59'}` : '';
      const filters = [duration && `${duration} min`, max_price && `max ${max_price}`, sortBy !== 'time' && `sorted by ${sortBy}`].filter(Boolean).join(', ');

      return slotResults({
        server,
        extra,
        heading: `Slots near "${location}" on ${date}${window} within ${maxDistanceKm} km${filters ? ` (${filters})` : ''}.`,
        search: {
          location,
          date,
          time_start: preferred_time_start ?? null,
          time_end: preferred_time_end ?? null,
          duration: duration ?? null,
          max_price: max_price ?? null,
          sort: sortBy,
          max_distance_km: maxDistanceKm,
        },
        all,
        limit: max_results ?? 20,
        withWeather: include_weather ?? true,
        emptyHint: 'Try a wider radius, another date, a different time window or no duration filter.',
        uiTitle: `${all.length} available slots - ${date}`,
      });
    }
  );
}
