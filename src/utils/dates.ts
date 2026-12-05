/**
 * Local-date helpers. `new Date('YYYY-MM-DD')` parses as UTC midnight, which is the
 * previous day west of Greenwich; these parse and format in server local time.
 */

/** Today as YYYY-MM-DD in local time. */
export function todayLocal(): string {
  return new Date().toLocaleDateString('en-CA');
}

/** Local midnight of a YYYY-MM-DD date. */
export function parseLocalDate(ymd: string): Date {
  return new Date(`${ymd}T00:00:00`);
}

/** YYYY-MM-DD plus `days` calendar days. */
export function addDays(ymd: string, days: number): string {
  const d = parseLocalDate(ymd);
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString('en-CA');
}

/**
 * True if an "HH:MM" start time is inside [start, end] (both inclusive, either optional).
 * When end < start the window crosses midnight (e.g. 22:00-01:00).
 */
export function inTimeWindow(time: string, start?: string, end?: string): boolean {
  if (start && end && end < start) return time >= start || time <= end;
  if (start && time < start) return false;
  if (end && time > end) return false;
  return true;
}
