import { addMonths } from './price-index/months';

export type MonthSource = 'transactions' | 'backfill' | 'none';

export type CashFlowMonth = {
  month: string; // 'YYYY-MM'
  income: number;
  incomeOutside: number; // part of income from outside-budget rows
  spending: number;
  spendingOutside: number;
  source: MonthSource;
};

export type CashFlowResponse = {
  year: number;
  minYear: number | null;
  targetPct: number | null;
  months: CashFlowMonth[];
};

/** The earliest and latest years the cash-flow report accepts. */
export const YEAR_RANGE = { min: 2000, max: 2100 } as const;

export type Totals = { income: number; spending: number; saved: number; rate: number | null };

/** Share of income kept; no rate when there is no income. */
export function savingsRate(income: number, spending: number): number | null {
  return income > 0 ? (income - spending) / income : null;
}

/** Months of `year` that have ended by `today` (`YYYY-MM-DD`), 0–12. */
export function finishedMonths(year: number, today: string): number {
  const todayYear = Number(today.slice(0, 4));
  if (year < todayYear) return 12;
  if (year > todayYear) return 0;
  return Number(today.slice(5, 7)) - 1;
}

/** The month still under way, if `year` is today's year. */
export function inProgressMonth(year: number, today: string): string | null {
  return year === Number(today.slice(0, 4)) ? today.slice(0, 7) : null;
}

/** Sums January through month `count` of `year`; `none` months count as zero. */
export function yearTotals(months: CashFlowMonth[], year: number, count: number): Totals {
  let income = 0;
  let spending = 0;
  for (const m of months) {
    const inRange = Number(m.month.slice(0, 4)) === year && Number(m.month.slice(5, 7)) <= count;
    if (!inRange || m.source === 'none') continue;
    income += m.income;
    spending += m.spending;
  }
  return { income, spending, saved: income - spending, rate: savingsRate(income, spending) };
}

/**
 * Rate over `month` and the 11 before it; null unless all 12 have data.
 * Callers decide whether the in-progress month is eligible.
 */
export function rolling12(months: CashFlowMonth[], month: string): number | null {
  const byMonth = new Map(months.map((m) => [m.month, m]));
  let income = 0;
  let spending = 0;
  for (let i = 0; i < 12; i++) {
    const m = byMonth.get(addMonths(month, -i));
    if (!m || m.source === 'none') return null;
    income += m.income;
    spending += m.spending;
  }
  return savingsRate(income, spending);
}

/** Twelve slots, January first; undefined where the month is missing. */
export function monthsOfYear(months: CashFlowMonth[], year: number): (CashFlowMonth | undefined)[] {
  return Array.from({ length: 12 }, (_, i) => {
    const key = `${year}-${String(i + 1).padStart(2, '0')}`;
    return months.find((m) => m.month === key);
  });
}
