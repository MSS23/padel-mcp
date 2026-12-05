/**
 * check_availability MCP Tool
 *
 * Check available time slots at a specific venue.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { checkVenueAvailability, getVenueDetails } from '../services/playtomic.js';
import { slotResults, slotResultsOutputSchema } from '../utils/slot-results.js';
import { inTimeWindow } from '../utils/dates.js';

export const checkAvailabilitySchema = {
  venue_id: z
    .string()
    .describe('The venue ID (obtained from find_nearby_courts)'),
  venue_name: z
    .string()
    .optional()
    .describe('Optional venue name for display purposes'),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .describe('Date to check availability (YYYY-MM-DD format)'),
  start_time: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional()
    .describe('Optional start time filter (HH:mm format, e.g., "09:00")'),
  end_time: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional()
    .describe('Optional end time filter (HH:mm format, e.g., "18:00")'),
  include_weather: z
    .boolean()
    .optional()
    .default(true)
    .describe('Include weather information for each slot (default: true)'),
};

export function registerCheckAvailability(server: McpServer): void {
  server.registerTool(
    'check_availability',
    {
      description:
        'Open slots at ONE venue on a date (venue_id from a search or find_nearby_courts). Optional start-time window. Same output as find_available_games.',
      inputSchema: checkAvailabilitySchema,
      outputSchema: slotResultsOutputSchema,
    },
    async ({ venue_id, venue_name, date, start_time, end_time, include_weather }, extra) => {
      try {
        const details = await getVenueDetails(venue_id);
        if (!details) {
          return {
            content: [{ type: 'text' as const, text: `Unknown venue_id "${venue_id}". Get a venue_id from find_nearby_courts or find_available_games first.` }],
            isError: true,
          };
        }
        venue_name ??= details.name;
      } catch {
        // Continue without venue details
      }

      // Get (simulated) availability, filtered to the start-time window
      const all = (await checkVenueAvailability(venue_id, date, venue_name)).filter((slot) => {
        const slotTime = slot.start_time.split('T')[1]?.substring(0, 5) ?? '00:00';
        return inTimeWindow(slotTime, start_time, end_time);
      });
      const window = start_time || end_time ? ` ${start_time ?? '00:00'}-${end_time ?? '23:59'}` : '';

      return slotResults({
        server,
        extra,
        heading: `Slots at ${venue_name ?? venue_id} (${venue_id}) on ${date}${window}.`,
        search: { venue_id, date, time_start: start_time ?? null, time_end: end_time ?? null },
        all,
        limit: Infinity,
        withWeather: include_weather ?? true,
        emptyHint: 'Try another date, a wider time window or a nearby venue.',
        uiTitle: `${venue_name ?? venue_id} - ${date}`,
      });
    }
  );
}
