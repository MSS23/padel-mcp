/**
 * Alerts Service
 *
 * Persistent storage for availability alerts with webhook notification support.
 * Alerts are stored in a JSON file and survive server restarts.
 */

import { mkdir, appendFile } from 'fs/promises';
import { join, dirname } from 'path';
import { homedir } from 'os';
import { randomUUID } from 'crypto';
import { checkVenueAvailability } from './playtomic.js';
import type { PersistentAlert, AlertCheckResult, TimeSlot } from '../types/index.js';
import { generateSlotBookingUrl } from '../utils/booking.js';
import { inTimeWindow } from '../utils/dates.js';
import { readJson, updateJson } from '../utils/json-store.js';

interface AlertsData {
  alerts: PersistentAlert[];
}

const emptyData = (): AlertsData => ({ alerts: [] });
const WEBHOOK_TIMEOUT_MS = 10_000;

class AlertsService {
  private alertsPath: string;
  private logPath: string;

  constructor() {
    const baseDir = join(homedir(), '.padel-finder');
    this.alertsPath = join(baseDir, 'alerts.json');
    this.logPath = join(baseDir, 'notifications.log');
  }

  /**
   * Load alerts from disk. Always re-read: `--check-alerts` and other server
   * processes write the same file, so an in-memory copy goes stale.
   */
  async load(): Promise<AlertsData> {
    const data = await readJson(this.alertsPath, emptyData);
    return Array.isArray(data.alerts) ? data : emptyData();
  }

  /** Read-modify-write the alerts file (atomic, serialised in this process). */
  private update<R>(fn: (data: AlertsData) => R | Promise<R>): Promise<R> {
    return updateJson(this.alertsPath, emptyData, (data) => {
      if (!Array.isArray(data.alerts)) data.alerts = [];
      return fn(data);
    });
  }

  /**
   * Get all alerts
   */
  async getAlerts(): Promise<PersistentAlert[]> {
    const data = await this.load();
    return data.alerts;
  }

  /**
   * Get active alerts only
   */
  async getActiveAlerts(): Promise<PersistentAlert[]> {
    const data = await this.load();
    return data.alerts.filter((a) => a.active && !a.triggered);
  }

  /**
   * Get a specific alert by ID
   */
  async getAlert(alertId: string): Promise<PersistentAlert | undefined> {
    const data = await this.load();
    return data.alerts.find((a) => a.id === alertId);
  }

  /**
   * Create a new alert
   */
  async createAlert(params: {
    venue_id: string;
    venue_name: string;
    date: string;
    time_start: string;
    time_end: string;
    notification_method: 'webhook' | 'log' | 'callback';
    webhook_url?: string;
  }): Promise<PersistentAlert> {
    return this.update((data) => {
      // Check for duplicate (same watch and same delivery)
      const existing = data.alerts.find(
        (a) =>
          a.venue_id === params.venue_id &&
          a.date === params.date &&
          a.time_start === params.time_start &&
          a.time_end === params.time_end &&
          a.notification_method === params.notification_method &&
          a.webhook_url === params.webhook_url &&
          a.active &&
          !a.triggered
      );

      if (existing) {
        return existing;
      }

      const alert: PersistentAlert = {
        id: randomUUID(),
        venue_id: params.venue_id,
        venue_name: params.venue_name,
        date: params.date,
        time_start: params.time_start,
        time_end: params.time_end,
        created_at: new Date().toISOString(),
        active: true,
        notification_method: params.notification_method,
        webhook_url: params.webhook_url,
        triggered: false,
      };

      data.alerts.push(alert);
      return alert;
    });
  }

  /**
   * Cancel an alert
   */
  async cancelAlert(alertId: string): Promise<boolean> {
    return this.update((data) => {
      const alert = data.alerts.find((a) => a.id === alertId);
      if (alert) alert.active = false;
      return Boolean(alert);
    });
  }

  /**
   * Delete an alert
   */
  async deleteAlert(alertId: string): Promise<boolean> {
    return this.update((data) => {
      const initialLength = data.alerts.length;
      data.alerts = data.alerts.filter((a) => a.id !== alertId);
      return data.alerts.length < initialLength;
    });
  }

  /**
   * Check a single alert for availability
   */
  async checkAlert(alert: PersistentAlert): Promise<AlertCheckResult> {
    const result: AlertCheckResult = {
      alert,
      available_slots: [],
      notified: false,
    };

    if (!alert.active || alert.triggered) {
      return result;
    }

    try {
      const slots = await checkVenueAvailability(alert.venue_id, alert.date, alert.venue_name);

      // Filter by time range
      const matchingSlots = slots.filter((slot) => {
        const slotTime = slot.start_time.split('T')[1]?.substring(0, 5) ?? '00:00';
        return inTimeWindow(slotTime, alert.time_start, alert.time_end);
      });

      // Re-check the stored alert under the file lock so it fires once even if the caller's
      // copy is stale. Mark it triggered only after delivery succeeds: a failed delivery
      // throws, nothing is written, and the next check retries.
      await this.update(async (data) => {
        const stored = data.alerts.find((a) => a.id === alert.id);
        if (!stored || !stored.active || stored.triggered) {
          if (stored) Object.assign(alert, stored);
          return;
        }
        stored.last_checked = new Date().toISOString();
        if (matchingSlots.length > 0) {
          await this.notifyAlert(stored, matchingSlots);
          stored.triggered = true;
          result.available_slots = matchingSlots;
          result.notified = true;
        }
        Object.assign(alert, stored);
      });
    } catch (error) {
      console.error(`Error checking alert ${alert.id}:`, error);
    }

    return result;
  }

  /**
   * Check all active alerts
   */
  async checkAllAlerts(): Promise<AlertCheckResult[]> {
    const activeAlerts = await this.getActiveAlerts();
    const results: AlertCheckResult[] = [];

    for (const alert of activeAlerts) {
      const result = await this.checkAlert(alert);
      results.push(result);

      // Small delay between checks
      await new Promise((resolve) => setTimeout(resolve, 300));
    }

    return results;
  }

  /**
   * Send notification for an alert. Throws if delivery fails.
   */
  private async notifyAlert(alert: PersistentAlert, slots: TimeSlot[]): Promise<void> {
    const payload = {
      type: 'slot_available',
      alert_id: alert.id,
      venue_name: alert.venue_name,
      date: alert.date,
      available_slots: slots.map((s) => ({
        time: s.start_time.split('T')[1]?.substring(0, 5),
        court: s.court_name,
        price: s.price,
        currency: s.currency,
      })),
      booking_url: generateSlotBookingUrl({
        venueId: alert.venue_id,
        startTime: slots[0].start_time,
        platform: 'playtomic',
      }),
      timestamp: new Date().toISOString(),
    };

    switch (alert.notification_method) {
      case 'webhook':
        if (alert.webhook_url) {
          await this.sendWebhook(alert.webhook_url, payload);
        }
        break;

      case 'log':
        await this.logNotification(payload);
        break;

      case 'callback':
        // Callback is handled by returning the result
        break;
    }
  }

  /**
   * Send webhook notification. Throws on a network error, timeout or non-2xx response.
   */
  private async sendWebhook(url: string, payload: object): Promise<void> {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'PadelFinderMCP/2.0',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new Error(`Webhook failed: ${response.status} ${response.statusText}`);
    }
  }

  /**
   * Log notification to file
   */
  private async logNotification(payload: object): Promise<void> {
    await mkdir(dirname(this.logPath), { recursive: true });
    const logEntry = `[${new Date().toISOString()}] ${JSON.stringify(payload)}\n`;
    await appendFile(this.logPath, logEntry);
  }

  /**
   * Clean up expired alerts (past date)
   */
  async cleanupExpired(): Promise<number> {
    const today = new Date().toLocaleDateString('en-CA');
    return this.update((data) => {
      const initialLength = data.alerts.length;
      data.alerts = data.alerts.filter((a) => a.date >= today);
      return initialLength - data.alerts.length;
    });
  }
}

// Export singleton instance
export const alerts = new AlertsService();

// Export helper functions for tools
export async function getAlerts(): Promise<PersistentAlert[]> {
  return alerts.getAlerts();
}

export async function getActiveAlerts(): Promise<PersistentAlert[]> {
  return alerts.getActiveAlerts();
}

export async function createAlert(params: {
  venue_id: string;
  venue_name: string;
  date: string;
  time_start: string;
  time_end: string;
  notification_method: 'webhook' | 'log' | 'callback';
  webhook_url?: string;
}): Promise<PersistentAlert> {
  return alerts.createAlert(params);
}

export async function cancelAlert(alertId: string): Promise<boolean> {
  return alerts.cancelAlert(alertId);
}

export async function checkAllAlerts(): Promise<AlertCheckResult[]> {
  return alerts.checkAllAlerts();
}
