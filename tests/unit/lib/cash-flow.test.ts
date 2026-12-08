import { describe, expect, it } from 'vitest';
import {
  finishedMonths,
  inProgressMonth,
  monthsOfYear,
  rolling12,
  savingsRate,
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

describe('rolling12', () => {
  const run = (from: string, n: number) =>
    Array.from({ length: n }, (_, i) => {
      const total = Number(from.slice(0, 4)) * 12 + Number(from.slice(5)) - 1 + i;
      const mo = `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
      return m(mo, 1000, 900);
    });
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
