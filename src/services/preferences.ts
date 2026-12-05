/**
 * Preferences Service
 *
 * Stores user preferences and favorite venues.
 * Persists to a JSON file for simplicity.
 */

import { join } from 'path';
import { homedir } from 'os';
import { readJson, updateJson } from '../utils/json-store.js';

export interface FavoriteVenue {
  venue_id: string;
  venue_name: string;
  nickname?: string;
  added_at: string;
}

export interface UserPreferences {
  default_location?: string;
  default_radius_km?: number;
  preferred_duration_minutes?: number;
  preferred_time_start?: string;
  preferred_time_end?: string;
  max_price?: number;
  favorites: FavoriteVenue[];
}

const defaults = (): UserPreferences => ({ favorites: [] });
const withDefaults = (p: UserPreferences): UserPreferences => {
  if (!Array.isArray(p.favorites)) p.favorites = [];
  return p;
};

class PreferencesService {
  private prefsPath: string;

  constructor() {
    // Store preferences in user's home directory
    this.prefsPath = join(homedir(), '.padel-finder', 'preferences.json');
  }

  /**
   * Load preferences from disk. Always re-read: another server process may have written them.
   */
  async load(): Promise<UserPreferences> {
    return withDefaults(await readJson(this.prefsPath, defaults));
  }

  /** Read-modify-write the preferences file (atomic, serialised in this process). */
  private update<R>(fn: (prefs: UserPreferences) => R): Promise<R> {
    return updateJson(this.prefsPath, defaults, (p) => fn(withDefaults(p)));
  }

  /**
   * Get all preferences
   */
  async getPreferences(): Promise<UserPreferences> {
    return this.load();
  }

  /**
   * Set a specific preference
   */
  async setPreference<K extends keyof UserPreferences>(
    key: K,
    value: UserPreferences[K]
  ): Promise<void> {
    await this.update((prefs) => {
      prefs[key] = value;
    });
  }

  /**
   * Get favorite venues
   */
  async getFavorites(): Promise<FavoriteVenue[]> {
    const prefs = await this.load();
    return prefs.favorites;
  }

  /**
   * Add a venue to favorites
   */
  async addFavorite(venue: Omit<FavoriteVenue, 'added_at'>): Promise<FavoriteVenue> {
    return this.update((prefs) => {
      // Check if already exists
      const existing = prefs.favorites.find((f) => f.venue_id === venue.venue_id);
      if (existing) {
        // Update nickname if provided
        if (venue.nickname) {
          existing.nickname = venue.nickname;
        }
        return existing;
      }

      const favorite: FavoriteVenue = {
        ...venue,
        added_at: new Date().toISOString(),
      };

      prefs.favorites.push(favorite);
      return favorite;
    });
  }

  /**
   * Remove a venue from favorites
   */
  async removeFavorite(venueId: string): Promise<boolean> {
    return this.update((prefs) => {
      const initialLength = prefs.favorites.length;
      prefs.favorites = prefs.favorites.filter((f) => f.venue_id !== venueId);
      return prefs.favorites.length < initialLength;
    });
  }

  /**
   * Check if a venue is a favorite
   */
  async isFavorite(venueId: string): Promise<boolean> {
    const prefs = await this.load();
    return prefs.favorites.some((f) => f.venue_id === venueId);
  }

  /**
   * Get default location if set
   */
  async getDefaultLocation(): Promise<string | undefined> {
    const prefs = await this.load();
    return prefs.default_location;
  }

  /**
   * Set default location
   */
  async setDefaultLocation(location: string): Promise<void> {
    await this.setPreference('default_location', location);
  }
}

// Export singleton instance
export const preferences = new PreferencesService();

// Helper function for tools
export async function getPreferences(): Promise<UserPreferences> {
  return preferences.getPreferences();
}
