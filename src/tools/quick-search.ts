/**
 * quick_search MCP Tool
 *
 * One-word shortcuts for common searches: tonight, tomorrow, weekend, etc.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { parseLocation } from '../services/geocoding.js';
import { findAvailableGamesWithFilters } from '../services/playtomic.js';
import { getPreferences } from '../services/preferences.js';
import { slotResults, slotResultsOutputSchema } from '../utils/slot-results.js';
import type { QuickSearchPreset } from '../types/index.js';

/**
 * Get date string for today
 */
// Dates use server local time (en-CA formats as YYYY-MM-DD); toISOString() would be UTC and roll over at the wrong hour.
function getTodayDate(): string {
  return new Date().toLocaleDateString('en-CA');
}

/**
 * Get date string for tomorrow
 */
function getTomorrowDate(): string {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return tomorrow.toLocaleDateString('en-CA');
}

/**
 * Get next Saturday and Sunday dates
 */
function getWeekendDates(): { saturday: string; sunday: string } {
  const today = new Date();
  const dayOfWeek = today.getDay();
  const daysUntilSaturday = (6 - dayOfWeek + 7) % 7 || 7;

  const saturday = new Date(today);
  saturday.setDate(today.getDate() + daysUntilSaturday);

  const sunday = new Date(saturday);
  sunday.setDate(saturday.getDate() + 1);

  return {
    saturday: saturday.toLocaleDateString('en-CA'),
    sunday: sunday.toLocaleDateString('en-CA'),
  };
}

/**
 * Get next week dates (Monday to Sunday)
 */
function getNextWeekDates(): { start: string; end: string } {
  const today = new Date();
  const dayOfWeek = today.getDay();
  const daysUntilNextMonday = (8 - dayOfWeek) % 7 || 7;

  const monday = new Date(today);
  monday.setDate(today.getDate() + daysUntilNextMonday);

  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  return {
    start: monday.toLocaleDateString('en-CA'),
    end: sunday.toLocaleDateString('en-CA'),
  };
}

/**
 * Get preset configuration
 */
function getPresetConfig(preset: QuickSearchPreset): {
  dates: string[];
  timeStart?: string;
  timeEnd?: string;
  sortBy: 'time' | 'price' | 'distance';
  description: string;
} {
  switch (preset) {
    case 'tonight':
      return {
        dates: [getTodayDate()],
        timeStart: '17:00',
        timeEnd: '23:59',
        sortBy: 'time',
        description: 'tonight (17:00-23:59)',
      };
    case 'tomorrow':
      return {
        dates: [getTomorrowDate()],
        timeStart: '09:00',
        timeEnd: '22:00',
        sortBy: 'time',
        description: `tomorrow (${getTomorrowDate()})`,
      };
    case 'weekend': {
      const { saturday, sunday } = getWeekendDates();
      return {
        dates: [saturday, sunday],
        sortBy: 'time',
        description: `this weekend (${saturday} & ${sunday})`,
      };
    }
    case 'next_week': {
      const { start, end } = getNextWeekDates();
      // Generate all dates in the week
      const dates: string[] = [];
      const current = new Date(start);
      const endDate = new Date(end);
      while (current <= endDate) {
        dates.push(current.toLocaleDateString('en-CA'));
        current.setDate(current.getDate() + 1);
      }
      return {
        dates,
        sortBy: 'time',
        description: `next week (${start} to ${end})`,
      };
    }
    case 'cheapest_today':
      return {
        dates: [getTodayDate()],
        sortBy: 'price',
        description: 'cheapest slots today',
      };
    default:
      return {
        dates: [getTodayDate()],
        sortBy: 'time',
        description: 'today',
      };
  }
}

export const quickSearchSchema = {
  preset: z
    .enum(['tonight', 'tomorrow', 'weekend', 'next_week', 'cheapest_today'])
    .describe('tonight (17:00+), tomorrow (09:00-22:00), weekend (Sat+Sun), next_week (Mon-Sun) or cheapest_today (price order)'),
  location: z
    .string()
    .optional()
    .describe('Place name, postcode or "lat,lon". Defaults to the location saved with set_default_location.'),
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
    .max(30)
    .optional()
    .default(15)
    .describe('Options returned across all dates (default 15; the text lists the first 10)'),
};

export function registerQuickSearch(server: McpServer): void {
  server.registerTool(
    'quick_search',
    {
      description:
        'Shortcut search with no date maths: tonight (17:00+), tomorrow, weekend, next_week or cheapest_today. Uses the saved default location when location is omitted. Same output as find_available_games.',
      inputSchema: quickSearchSchema,
      outputSchema: slotResultsOutputSchema,
    },
    async ({ preset, location, max_distance_km, max_results }, extra) => {
      const maxDistanceKm = max_distance_km ?? 10;

      // Get location from parameter or preferences
      const searchLocation = location ?? (await getPreferences()).default_location;
      if (!searchLocation) {
        return {
          content: [{ type: 'text' as const, text: 'No location given and no default saved. Pass location, or call set_default_location first.' }],
          isError: true,
        };
      }

      const coords = await parseLocation(searchLocation);
      if (!coords) {
        return {
          content: [{ type: 'text' as const, text: `Could not find location: "${searchLocation}". Try a different place name, a postcode or "lat,lon".` }],
          isError: true,
        };
      }

      const config = getPresetConfig(preset);

      // Search across all dates in the preset
      const all: Awaited<ReturnType<typeof findAvailableGamesWithFilters>> = [];
      for (const date of config.dates) {
        try {
          all.push(
            ...(await findAvailableGamesWithFilters(coords, date, {
              preferredTimeStart: config.timeStart,
              preferredTimeEnd: config.timeEnd,
              maxDistanceKm,
              sortBy: config.sortBy,
            }))
          );
          // Small delay between dates
          if (config.dates.length > 1) {
            await new Promise((resolve) => setTimeout(resolve, 300));
          }
        } catch (error) {
          console.error(`Error searching ${date}: ${error}`);
        }
      }

      if (config.sortBy === 'price') {
        all.sort((a, b) => a.price - b.price);
      } else {
        all.sort((a, b) => a.start_time.localeCompare(b.start_time));
      }

      return slotResults({
        server,
        extra,
        heading: `Quick search "${preset}" near "${searchLocation}": ${config.description}, within ${maxDistanceKm} km.`,
        search: { preset, location: searchLocation, dates: config.dates, time_start: config.timeStart ?? null, time_end: config.timeEnd ?? null, max_distance_km: maxDistanceKm },
        all,
        limit: max_results ?? 15,
        withWeather: true,
        emptyHint: 'Try another preset, a wider radius or a different location.',
        uiTitle: `Quick search: ${preset}`,
      });
    }
  );
}
