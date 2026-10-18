// Calendar-day arithmetic on `YYYY-MM-DD` strings, independent of the machine's time zone.
const PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

function toUtcMs(localDate: string): number {
  const match = PATTERN.exec(localDate);
  if (!match) throw new RangeError(`Invalid local date: ${localDate}`);
  const [, y, m, d] = match;
  const ms = Date.UTC(Number(y), Number(m) - 1, Number(d));
  // Reject overflowed dates such as 2026-02-31.
  if (new Date(ms).toISOString().slice(0, 10) !== localDate) throw new RangeError(`Invalid local date: ${localDate}`);
  return ms;
}

/** Whole days from `from` to `to` (positive when `to` is later). */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / MS_PER_DAY);
}

export function addDays(localDate: string, days: number): string {
  return new Date(toUtcMs(localDate) + days * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Day of week for a local date: 0 = Sunday ... 6 = Saturday (calendar fact, independent of time zone). */
export function weekdayOf(localDate: string): number {
  return new Date(toUtcMs(localDate)).getUTCDay();
}

/** The Monday of the week containing the date. */
export function startOfWeek(localDate: string): string {
  const offset = (weekdayOf(localDate) + 6) % 7;
  return addDays(localDate, -offset);
}

/** The first day of the month containing the date. */
export function startOfMonth(localDate: string): string {
  toUtcMs(localDate); // validates
  return `${localDate.slice(0, 7)}-01`;
}
