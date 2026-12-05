/**
 * Tool Registration
 *
 * Registers all MCP tools with the server.
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerFindCourts } from './find-courts.js';
import { registerCheckAvailability } from './check-availability.js';
import { registerFindAvailableGames } from './find-available-games.js';
import { registerSetNotification } from './set-notification.js';
import { registerCheckAlerts } from './check-alerts.js';
import { registerGetVenueDetails } from './get-venue-details.js';
import { registerFavorites } from './favorites.js';
import { registerQuickSearch } from './quick-search.js';
import { registerBookCourt } from './book-court.js';
import { registerPeakHours } from './peak-hours.js';

export const SERVER_INSTRUCTIONS = `Padel Finder: find and watch padel court slots in the UK.

IMPORTANT: all venue and slot data is SIMULATED (about 35 fictional UK venues, generated prices and availability), not live Playtomic data. Say so when presenting results. Booking links are demo links, not confirmed availability. book_court is a demo checkout: nothing is ever booked or paid.

Pick one tool:
- tonight / tomorrow / weekend / next week / cheapest today -> quick_search.
- A specific date, time window, duration (60/90/120) or max price -> find_available_games. Cheapest -> find_available_games with sort "price".
- Venues near a place -> find_nearby_courts. One venue's slots -> check_availability. Courts and amenities -> get_venue_details. Busy vs quiet hours at one venue -> get_peak_hours.
- Favourites -> save_favorite_venue, list_favorite_venues, remove_favorite_venue; quick_book_check checks them all for a date. set_default_location saves the location quick_search uses.
- Alerts -> set_availability_alert, list_availability_alerts, cancel_availability_alert. Nothing polls on its own: call check_alerts to evaluate them.
Search results: the text lists venues and the first 10 slots; the full list is in structuredContent. Locations accept a place name, postcode or "lat,lon".`;

/**
 * Create a fully configured MCP server. One instance per transport/connection.
 */
export function createPadelServer(): McpServer {
  const server = new McpServer(
    { name: 'padel-finder', version: '2.1.0' },
    { instructions: SERVER_INSTRUCTIONS }
  );
  registerTools(server);
  return server;
}

/**
 * Register all MCP tools with the server
 */
export function registerTools(server: McpServer): void {
  // Search
  registerQuickSearch(server);
  registerFindAvailableGames(server);
  registerFindCourts(server);
  registerCheckAvailability(server);
  registerGetVenueDetails(server);
  registerPeakHours(server);

  // Favorites + alerts
  registerFavorites(server);
  registerSetNotification(server);
  registerCheckAlerts(server);

  // Demo checkout (no real booking)
  registerBookCourt(server);
}
