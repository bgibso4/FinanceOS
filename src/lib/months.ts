/** A calendar month as `YYYY-MM`. Never time-zone converted; sorts as text. */
export type MonthKey = string;

/** The UTC calendar month a moment falls in. */
export function monthOf(d: Date): MonthKey {
  return d.toISOString().slice(0, 7);
}

/** Month `index` (0 = January) of `year`: `monthKey(2026, 0)` → `2026-01`. */
export function monthKey(year: number, index: number): MonthKey {
  return `${year}-${String(index + 1).padStart(2, '0')}`;
}

export function addMonths(m: MonthKey, n: number): MonthKey {
  const total = Number(m.slice(0, 4)) * 12 + (Number(m.slice(5, 7)) - 1) + n;
  const year = Math.floor(total / 12);
  return `${String(year).padStart(4, '0')}-${String((total % 12) + 1).padStart(2, '0')}`;
}

/** `Sep 2026` or `September 2026`. */
export function fmtMonth(m: MonthKey, style: 'short' | 'long'): string {
  return new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-US', {
    month: style,
    year: 'numeric',
    timeZone: 'UTC',
  });
}
