/** The user's current calendar day (`YYYY-MM-DD`) in an IANA time zone. Falls back to UTC for an unknown zone. */
export function localDateInZone(now: Date, timeZone: string): string {
  try {
    // The en-CA locale formats dates as YYYY-MM-DD.
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

/** Date column value (UTC midnight) for a `YYYY-MM-DD` string. */
export function dateOnly(localDate: string): Date {
  return new Date(`${localDate}T00:00:00.000Z`);
}

export function toLocalDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}
