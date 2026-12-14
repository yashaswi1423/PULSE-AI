export const DEFAULT_DISPLAY_TIMEZONE = "Asia/Kolkata";
const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;

/**
 * Always derives current UTC instant from the host system clock.
 * Never assumes or hardcodes a calendar date.
 */
export function nowUtc(): Date {
  return new Date();
}

/**
 * Computes the lower-bound UTC timestamp for fetching a source:
 * - First run (lastSuccessAt is null/undefined): backfills `backfillDays` (default 30) from `now`.
 * - Subsequent runs: `lastSuccessAt - overlapMinutes` so boundary items are never missed
 *   (URL hash cache prevents double-processing).
 */
export function computeFetchSince(
  lastSuccessAt: Date | null | undefined,
  backfillDays = 30,
  overlapMinutes = 5,
  now: Date = nowUtc()
): Date {
  if (!lastSuccessAt) {
    return new Date(now.getTime() - backfillDays * MS_PER_DAY);
  }
  return new Date(lastSuccessAt.getTime() - overlapMinutes * MS_PER_MINUTE);
}

/**
 * Safely parses any RSS/API date value into a UTC Date.
 * Clamps timestamps > 24 hours in the future to `fallbackNow` to guard against broken feed clocks.
 */
export function toUtcDate(
  input: string | number | Date | null | undefined,
  fallbackNow: Date = nowUtc()
): Date {
  if (!input) return new Date(fallbackNow.getTime());
  const parsed = input instanceof Date ? new Date(input.getTime()) : new Date(input);
  if (Number.isNaN(parsed.getTime())) {
    return new Date(fallbackNow.getTime());
  }
  const maxAllowed = fallbackNow.getTime() + MS_PER_DAY;
  if (parsed.getTime() > maxAllowed) {
    return new Date(fallbackNow.getTime());
  }
  return parsed;
}

/**
 * Returns YYYY-MM-DD in UTC (used for daily LLM budget accounting).
 */
export function utcDateKey(date: Date = nowUtc()): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Returns the UTC start of the ISO week (Monday 00:00:00.000Z) for a given date.
 */
export function startOfUtcWeek(date: Date = nowUtc()): Date {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diff);
  return d;
}

/**
 * Formats a UTC Date in the viewer's timezone, defaulting to Asia/Kolkata.
 */
export function formatInTimezone(
  date: Date | string,
  timeZone: string = DEFAULT_DISPLAY_TIMEZONE
): string {
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone,
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(d);
  } catch {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: DEFAULT_DISPLAY_TIMEZONE,
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(d);
  }
}

/**
 * Formats a compact relative time string ("5m ago", "3h ago", "2d ago").
 */
export function formatTimeAgo(date: Date | string, now: Date = nowUtc()): string {
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "";
  const diffMs = Math.max(0, now.getTime() - d.getTime());
  if (diffMs < MS_PER_MINUTE) return "just now";
  if (diffMs < MS_PER_HOUR) return `${Math.floor(diffMs / MS_PER_MINUTE)}m ago`;
  if (diffMs < MS_PER_DAY) return `${Math.floor(diffMs / MS_PER_HOUR)}h ago`;
  const days = Math.floor(diffMs / MS_PER_DAY);
  if (days < 30) return `${days}d ago`;
  return formatInTimezone(d);
}
