import { describe, expect, it } from 'vitest';
import {
  finishedMonths,
  hasYearData,
  inProgressMonth,
  monthsOfYear,
  rolling12,
  rollingAt,
  savingsRate,
  yearColumns,
  yearTotals,
  type CashFlowMonth,
  type MonthSource,
} from '@/lib/cash-flow';

const m = (
  month: string,
  income: number,
  spending: number,
  source: MonthSource = 'transactions'
): CashFlowMonth => ({ month, income, incomeOutside: 0, spending, spendingOutside: 0, source });

describe('savingsRate', () => {
  it('is saved over income', () => {
    expect(savingsRate(8510, 12869)).toBeCloseTo(-0.5122, 4);
  });
  it('has no rate for non-positive income', () => {
    expect(savingsRate(0, 100)).toBeNull();
    expect(savingsRate(-50, 10)).toBeNull();
  });
  it('goes above 100% when spending is negative', () => {
    expect(savingsRate(1000, -200)).toBeCloseTo(1.2);
  });
});

describe('finishedMonths / inProgressMonth', () => {
  it('counts only ended months', () => {
    expect(finishedMonths(2026, '2026-12-08')).toBe(11);
    expect(finishedMonths(2025, '2026-12-08')).toBe(12);
    expect(finishedMonths(2027, '2026-12-08')).toBe(0);
    expect(finishedMonths(2026, '2026-01-31')).toBe(0);
  });
  it('is in progress only this year', () => {
    expect(inProgressMonth(2026, '2026-12-08')).toBe('2026-12');
    expect(inProgressMonth(2025, '2026-12-08')).toBeNull();
  });
});

describe('yearTotals', () => {
  it('is a ratio of sums, not an average of rates', () => {
    const months = [m('2026-01', 1000, 500), m('2026-02', 3000, 3000)];
    expect(yearTotals(months, 2026, 2)).toEqual({
      income: 4000,
      spending: 3500,
      saved: 500,
      rate: 0.125,
    });
  });
  it('stops at count', () => {
    const months = [m('2026-01', 1000, 500), m('2026-02', 3000, 3000), m('2026-03', 9000, 1)];
    expect(yearTotals(months, 2026, 2).income).toBe(4000);
  });
  it('ignores other years and counts none-source months as zero', () => {
    const months = [m('2025-01', 500, 0), m('2026-01', 1000, 500), m('2026-02', 7, 7, 'none')];
    expect(yearTotals(months, 2026, 2).income).toBe(1000);
  });
});

/** `n` months of 1,000 in / 900 out (10%) starting at `from`. */
const run = (from: string, n: number) =>
  Array.from({ length: n }, (_, i) => {
    const total = Number(from.slice(0, 4)) * 12 + Number(from.slice(5)) - 1 + i;
    const mo = `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
    return m(mo, 1000, 900);
  });

describe('rolling12', () => {
  it('needs all twelve months', () => {
    const months = run('2025-12', 12);
    expect(rolling12(months, '2026-11')).toBeCloseTo(0.1);
    const gap = months.map((x) => (x.month === '2026-06' ? { ...x, source: 'none' as const } : x));
    expect(rolling12(gap, '2026-11')).toBeNull();
    expect(rolling12(months, '2026-10')).toBeNull();
  });
  it('is null when income sums to zero or less', () => {
    const months = run('2025-12', 12).map((x) => ({ ...x, income: 0 }));
    expect(rolling12(months, '2026-11')).toBeNull();
  });
});

describe('monthsOfYear', () => {
  it('returns 12 slots with undefined for missing months', () => {
    const slots = monthsOfYear([m('2026-03', 1, 1)], 2026);
    expect(slots).toHaveLength(12);
    expect(slots[2]?.month).toBe('2026-03');
    expect(slots[0]).toBeUndefined();
  });
});

describe('rollingAt', () => {
  const months = run('2025-01', 24);
  it('reads rolling12 before the in-progress month', () => {
    expect(rollingAt(months, '2026-11', '2026-12')).toBeCloseTo(0.1);
    expect(rollingAt(months, '2026-11', null)).toBeCloseTo(0.1);
  });
  it('is null for the in-progress month and later', () => {
    expect(rollingAt(months, '2026-12', '2026-12')).toBeNull();
    expect(rollingAt(months, '2026-12', '2026-11')).toBeNull();
  });
});

describe('hasYearData', () => {
  it('needs a month with data in that year', () => {
    expect(hasYearData([m('2025-07', 1, 1)], 2025)).toBe(true);
    expect(hasYearData([m('2025-07', 1, 1)], 2024)).toBe(false);
  });
  it('treats a gap year of none months as no data', () => {
    const months = [
      m('2024-12', 1, 1),
      ...run('2025-01', 12).map((x) => ({ ...x, source: 'none' as const })),
      m('2026-01', 1, 1),
    ];
    expect(hasYearData(months, 2025)).toBe(false);
  });
});

describe('yearColumns', () => {
  it('derives each month of the year with last year alongside', () => {
    const months = run('2025-01', 24).map((x) =>
      x.month === '2026-03'
        ? m('2026-03', 0, 0, 'none')
        : x.month === '2026-12'
          ? m('2026-12', 2000, 500)
          : x
    );
    const cols = yearColumns(months, 2026, '2026-12');

    expect(cols).toHaveLength(12);
    expect(cols.map((c) => c.month)).toEqual(
      Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`)
    );

    expect(cols[0]).toMatchObject({ saved: 100, inProgress: false });
    expect(cols[0].rate).toBeCloseTo(0.1);
    expect(cols[0].lastRate).toBeCloseTo(0.1);
    expect(cols[0].rolling).toBeCloseTo(0.1);
    expect(cols[0].data?.source).toBe('transactions');

    // A none month has no figures and breaks the rolling run from there on.
    expect(cols[2]).toMatchObject({ data: null, saved: null, rate: null, rolling: null });
    expect(cols[2].lastRate).toBeCloseTo(0.1);

    // The in-progress month has its own figures but no rolling value.
    expect(cols[11]).toMatchObject({ saved: 1500, rate: 0.75, rolling: null, inProgress: true });
  });
  it('has no last-year rate where last year has no data', () => {
    const cols = yearColumns([m('2026-01', 1000, 500)], 2026, null);
    expect(cols.every((c) => c.lastRate === null)).toBe(true);
    expect(cols[0].rate).toBe(0.5);
    expect(cols[1]).toMatchObject({ data: null, rate: null, saved: null, inProgress: false });
  });
});
