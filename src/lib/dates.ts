import { utcDay } from './investments/dates';

/**
 * Three kinds of date:
 * - Calendar days: transactions and the like, with no time of day, stored at UTC midnight.
 *   Show them as stored, with `fmtCalendarDay`; converting to local moves them a day.
 * - Moments: e.g. last synced. Stored in UTC, shown in local time.
 * - Today: the user's own date, `localDay`. The server runs on the user's machine, so its zone
 *   is theirs. `new Date().toISOString()` is the UTC date, a day ahead late in the evening.
 */

/** `YYYY-MM-DD` on the user's own clock. */
export function localDay(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

const DAY_MS = 86_400_000;

/** Whole days from one `YYYY-MM-DD` day to another (negative when `b` is earlier). */
export const daysBetween = (a: string, b: string): number =>
  Math.round((utcDay(b).getTime() - utcDay(a).getTime()) / DAY_MS);

/** Today as a stored calendar day. */
export const storedToday = (now: Date = new Date()): Date => utcDay(localDay(now));

/** Formats a calendar day (`YYYY-MM-DD`, or a stored date) as it is, with no time-zone shift. */
export const fmtCalendarDay = (iso: string, opts: Intl.DateTimeFormatOptions = {}): string =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-US', {
    ...opts,
    timeZone: 'UTC',
  });

/** For dates that may be either kind: UTC midnight is a calendar day, anything else a moment. */
export const fmtStoredDate = (iso: string, opts: Intl.DateTimeFormatOptions = {}): string =>
  iso.slice(10) === 'T00:00:00.000Z'
    ? fmtCalendarDay(iso, opts)
    : new Date(iso).toLocaleDateString('en-US', opts);

/** Formats a moment (an ISO timestamp) in local time, e.g. "2:14 pm"; `opts` adds a date part. */
export const fmtMoment = (
  iso: string,
  opts: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' }
): string =>
  new Date(iso)
    .toLocaleString('en-US', { hour: 'numeric', minute: '2-digit', ...opts })
    .replace(/ (AM|PM)$/, (m) => m.toLowerCase());

/** The stored span of a month. `monthIndex` is 0-based and may run past either end of the year. */
export const utcMonthRange = (year: number, monthIndex: number): { start: Date; end: Date } => ({
  start: new Date(Date.UTC(year, monthIndex, 1)),
  end: new Date(Date.UTC(year, monthIndex + 1, 0, 23, 59, 59, 999)),
});

/** `d` moved `months` calendar months in UTC, its day held to the target month's length. */
export const shiftUtcMonths = (d: Date, months: number): Date => {
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(
      year,
      month,
      Math.min(d.getUTCDate(), lastDay),
      d.getUTCHours(),
      d.getUTCMinutes(),
      d.getUTCSeconds(),
      d.getUTCMilliseconds()
    )
  );
};
