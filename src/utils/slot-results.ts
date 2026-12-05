/**
 * Shared output for slot searches (find_available_games, quick_search, check_availability).
 *
 * The model gets a compact text summary (venue roll-up + top slots, one line each) and
 * the full list as structuredContent (matching slotResultsOutputSchema). The HTML widget
 * is only attached when the client renders one (see uiClientFor).
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { getVenueDetails } from '../services/playtomic.js';
import { getWeatherForSlot } from '../services/weather.js';
import { generateSlotBookingUrl } from './booking.js';
import { generateSlotCalendarLink } from './calendar.js';
import { getUIAdapter, generateWidgetSessionId, uiClientFor } from './ui-adapter.js';
import { determineDisplayMode } from '../widget-renderer/bundler.js';
import type { EnhancedTimeSlot, TimeSlot } from '../types/index.js';

/** Options listed in the text summary; the rest are only in structuredContent. */
export const TEXT_SLOT_LIMIT = 10;
const TEXT_VENUE_LIMIT = 8;

type Slot = TimeSlot & { distance_km?: number };

export const slotResultsOutputSchema = {
  search: z.record(z.string(), z.unknown()).describe('The search parameters used'),
  total_found: z.number().describe('Matching slots before the result limit'),
  venues: z
    .array(
      z.object({
        venue_id: z.string(),
        venue: z.string(),
        distance_km: z.number().optional(),
        slots: z.number(),
        min_price: z.number(),
        min_price_per_hour: z.number(),
        currency: z.string(),
      })
    )
    .describe('One row per venue with matches, cheapest per hour first'),
  slots: z.array(
    z.object({
      venue_id: z.string(),
      venue: z.string(),
      courts: z.array(z.string()).describe('Courts free at this time and price'),
      date: z.string(),
      start: z.string().describe('HH:mm local'),
      end: z.string(),
      duration_minutes: z.number(),
      price: z.number(),
      currency: z.string(),
      distance_km: z.number().optional(),
      booking_url: z.string().optional().describe('Demo link, not confirmed availability'),
      weather: z
        .object({ temp_c: z.number(), condition: z.string(), rain_pct: z.number(), playable: z.boolean() })
        .optional(),
    })
  ),
};

const hhmm = (iso: string) => iso.split('T')[1]?.substring(0, 5) ?? '';
const round2 = (n: number) => Math.round(n * 100) / 100;
const perHour = (s: TimeSlot) => (s.price / s.duration_minutes) * 60;
// Currency is a symbol ("£") in the mock data, a code ("EUR") elsewhere.
const money = (currency: string, n: number) => `${currency}${currency.length > 1 ? ' ' : ''}${n.toFixed(2)}`;

/** Add booking link, calendar link, venue address and (optionally) weather to each slot. */
export async function enrichSlots(slots: Slot[], withWeather: boolean): Promise<EnhancedTimeSlot[]> {
  const out: EnhancedTimeSlot[] = [];
  for (const slot of slots) {
    const details = await getVenueDetails(slot.venue_id).catch(() => null);
    const venueAddress = details ? `${details.address}, ${details.city}` : '';
    const bookingUrl = generateSlotBookingUrl({ venueId: slot.venue_id, startTime: slot.start_time, platform: 'playtomic' }) ?? undefined;
    const enhanced: EnhancedTimeSlot = {
      ...slot,
      booking_url: bookingUrl,
      calendar_link: generateSlotCalendarLink({
        venueName: slot.venue_name,
        venueAddress,
        courtName: slot.court_name,
        startTime: slot.start_time,
        endTime: slot.end_time,
        price: slot.price,
        currency: slot.currency,
        bookingUrl,
      }),
      venue_address: venueAddress,
      venue_coordinates: details?.coordinates,
      venue_phone: details?.phone,
      venue_website: details?.website,
    };
    if (withWeather && details?.coordinates) {
      enhanced.weather = (await getWeatherForSlot(details.coordinates, slot.start_time).catch(() => null)) ?? undefined;
    }
    out.push(enhanced);
  }
  return out;
}

/**
 * Build the tool result: compact text + structuredContent, plus the widget for UI clients.
 * `all` is every matching slot, already sorted. Slots with the same venue, time and price
 * on different courts become one option (with a `courts` list); the first `limit` options
 * are enriched and returned.
 */
export async function slotResults(params: {
  server: McpServer;
  extra?: Parameters<typeof uiClientFor>[1];
  heading: string;
  search: Record<string, unknown>;
  all: Slot[];
  limit: number;
  withWeather: boolean;
  emptyHint: string;
  uiTitle: string;
}) {
  const { server, extra, heading, search, all, limit, withWeather, emptyHint, uiTitle } = params;

  const groups = new Map<string, Slot[]>();
  for (const s of all) {
    const key = `${s.venue_id}|${s.start_time}|${s.end_time}|${s.price}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  const options = [...groups.values()].slice(0, limit);
  const listed = await enrichSlots(options.flat(), withWeather); // UI cards stay per court
  const firstOfEach: EnhancedTimeSlot[] = [];
  for (let i = 0, n = 0; n < options.length; i += options[n].length, n++) firstOfEach.push(listed[i]);

  const byVenue = new Map<string, Slot[]>();
  for (const s of all) byVenue.set(s.venue_id, [...(byVenue.get(s.venue_id) ?? []), s]);
  const venues = [...byVenue.entries()]
    .map(([venue_id, vs]) => ({
      venue_id,
      venue: vs[0].venue_name,
      distance_km: vs[0].distance_km,
      slots: vs.length,
      min_price: Math.min(...vs.map((s) => s.price)),
      min_price_per_hour: round2(Math.min(...vs.map(perHour))),
      currency: vs[0].currency,
    }))
    .sort((a, b) => a.min_price_per_hour - b.min_price_per_hour);

  const slots = firstOfEach.map((s, i) => ({
    venue_id: s.venue_id,
    venue: s.venue_name,
    courts: options[i].map((o) => o.court_name),
    date: s.start_time.split('T')[0],
    start: hhmm(s.start_time),
    end: hhmm(s.end_time),
    duration_minutes: s.duration_minutes,
    price: s.price,
    currency: s.currency,
    distance_km: (s as Slot).distance_km,
    booking_url: s.booking_url,
    weather: s.weather
      ? { temp_c: s.weather.temperature_c, condition: s.weather.condition, rain_pct: s.weather.precipitation_chance, playable: s.weather.is_playable }
      : undefined,
  }));

  const lines = [heading];
  if (all.length === 0) {
    lines.push(`No slots found. ${emptyHint}`);
  } else {
    lines.push(`${all.length} open court slot(s) at ${venues.length} venue(s), ${groups.size} distinct venue/time/price option(s). Simulated demo data; booking links are demo links.`);
    lines.push('Venues (venue_id: name, km, slots, from price, cheapest per hour):');
    for (const v of venues.slice(0, TEXT_VENUE_LIMIT)) {
      const km = v.distance_km !== undefined ? `, ${v.distance_km}km` : '';
      lines.push(`- ${v.venue_id}: ${v.venue}${km}, ${v.slots}, from ${money(v.currency, v.min_price)}, ${money(v.currency, v.min_price_per_hour)}/h`);
    }
    if (venues.length > TEXT_VENUE_LIMIT) lines.push(`- +${venues.length - TEXT_VENUE_LIMIT} more venues`);
    lines.push('Options (venue_id | date start-end | min | price | courts | weather | booking link):');
    for (const s of slots.slice(0, TEXT_SLOT_LIMIT)) {
      const w = s.weather ? `${s.weather.temp_c}°C ${s.weather.condition} ${s.weather.rain_pct}% rain${s.weather.playable ? '' : ' (not playable)'}` : '-';
      lines.push(`${s.venue_id} | ${s.date} ${s.start}-${s.end} | ${s.duration_minutes} | ${money(s.currency, s.price)} | ${s.courts.length > 1 ? `${s.courts.length} courts` : s.courts[0]} | ${w} | ${s.booking_url ?? '-'}`);
    }
    const hidden = groups.size - Math.min(slots.length, TEXT_SLOT_LIMIT);
    if (hidden > 0) lines.push(`+${hidden} more option(s) not listed${slots.length > TEXT_SLOT_LIMIT ? ` (${slots.length - TEXT_SLOT_LIMIT} in structured results)` : ''}: narrow the time window, filter by duration or change sort.`);
  }

  const result: {
    content: Array<{ type: 'text'; text: string } | { type: 'resource'; resource: { uri: string; mimeType: string; text: string } }>;
    structuredContent: Record<string, unknown>;
    _meta?: Record<string, unknown>;
  } = {
    content: [{ type: 'text', text: lines.join('\n') }],
    structuredContent: { search, total_found: all.length, venues, slots },
  };

  // Widgets only for clients that render them; for everyone else they are pure token cost.
  const client = uiClientFor(server, extra);
  if (client) {
    const adapter = getUIAdapter(client);
    const widgetSessionId = generateWidgetSessionId('slots');
    const cards = listed.slice(0, limit); // same card count as before the options grouping
    const ui = cards.length
      ? await adapter.createSlotCardsUI(cards, { groupByVenue: true, maxSlotsPerVenue: 5, title: uiTitle, widgetSessionId, enableBooking: true })
      : await adapter.createEmptyStateUI({ title: 'No Courts Available', message: `${heading} No slots found.`, suggestions: [emptyHint] });
    result.content.push(ui);
    const displayMode = determineDisplayMode(cards, 'results');
    result._meta =
      client === 'chatgpt'
        ? {
            'openai/outputTemplate': ui.resource.uri,
            'openai/toolInvocation/invoked': `Found ${all.length} available slots`,
            widgetSessionId,
            displayMode,
          }
        : { goose: { toolUI: { displayType: displayMode === 'fullscreen' ? 'sidecar' : 'inline', name: uiTitle, renderer: 'mcp-ui' } } };
  }

  return result;
}
