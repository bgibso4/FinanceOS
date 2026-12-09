import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { CashFlowTable } from '@/components/reports/cash-flow-table';
import { yearTotals, type CashFlowMonth, type MonthSource } from '@/lib/cash-flow';

afterEach(cleanup);

const key = (year: number, i: number) => `${year}-${String(i + 1).padStart(2, '0')}`;

const month = (
  m: string,
  income: number,
  spending: number,
  source: MonthSource = 'transactions',
  outside: { incomeOutside?: number; spendingOutside?: number } = {}
): CashFlowMonth => ({
  month: m,
  income,
  incomeOutside: outside.incomeOutside ?? 0,
  spending,
  spendingOutside: outside.spendingOutside ?? 0,
  source,
});

/** 2025 at 10% all year; 2026 at 30% through Nov, Dec in progress. */
function data(overrides: CashFlowMonth[] = []): CashFlowMonth[] {
  const base = [
    ...Array.from({ length: 12 }, (_, i) => month(key(2025, i), 8000, 7200)),
    ...Array.from({ length: 12 }, (_, i) =>
      month(key(2026, i), i === 11 ? 500 : 10000, i === 11 ? 100 : 7000)
    ),
  ];
  return base.map((m) => overrides.find((o) => o.month === m.month) ?? m);
}

function renderTable(months: CashFlowMonth[]) {
  render(
    <CashFlowTable
      finished={11}
      hrefFor={(m) => `/analytics?at=${m}`}
      inProgress="2026-12"
      months={months}
      year={2026}
    />
  );
}

const row = (name: string) => screen.getByRole('row', { name: new RegExp(`^${name}`) });
/** Row name cell first, then Jan..Dec, then YTD. */
const cells = (r: HTMLElement) => within(r).getAllByRole('cell');

describe('CashFlowTable', () => {
  it('outsideRowsOnlyWhenAny', () => {
    renderTable(data());
    expect(screen.queryAllByText(/Outside budget/)).toHaveLength(0);
    cleanup();
    renderTable(data([month('2026-06', 10000, 9830, 'transactions', { spendingOutside: 2830 })]));
    expect(screen.getAllByText(/Outside budget/)).toHaveLength(1);
    const outside = cells(screen.getByRole('row', { name: /Outside budget/ }));
    expect(outside[6].textContent).toBe('$2,830');
    // it sits under Spending, not Income
    expect(
      screen.getByRole('row', { name: /Outside budget/ }).previousElementSibling?.textContent
    ).toMatch(/^Spending/);
  });

  it('bothOutsideRowsHaveUniqueKeys', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderTable(
      data([
        month('2026-03', 10500, 7000, 'transactions', { incomeOutside: 500 }),
        month('2026-06', 10000, 9830, 'transactions', { spendingOutside: 2830 }),
      ])
    );
    expect(screen.getAllByRole('row', { name: /Outside budget/ })).toHaveLength(2);
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it('showsIncomeOutsideRowWhenOutsideIncome', () => {
    renderTable(data([month('2026-03', 10500, 7000, 'transactions', { incomeOutside: 500 })]));
    const outside = screen.getByRole('row', { name: /Outside budget/ });
    expect(outside.previousElementSibling?.textContent).toMatch(/^Income/);
  });

  it('backfillShowsDash', () => {
    renderTable(
      data([
        month('2026-02', 9000, 8000, 'backfill'),
        month('2026-06', 10000, 9830, 'transactions', { spendingOutside: 2830 }),
      ])
    );
    const outside = cells(screen.getByRole('row', { name: /Outside budget/ }));
    expect(outside[2].textContent).toBe('—'); // Feb, backfill
    expect(outside[1].textContent).toBe('·'); // Jan, transactions with none
  });

  it('inProgressShadedAndOutOfYtd', () => {
    const months = data();
    renderTable(months);
    const dec = screen.getByRole('columnheader', { name: /Dec/ });
    expect(dec.textContent).toContain('in progress');
    expect(dec.className).toContain('bg-[var(--bg-secondary)]');
    expect(cells(row('Income'))[12].className).toContain('bg-[var(--bg-secondary)]');
    expect(cells(row('Income'))[11].className).not.toContain('bg-[var(--bg-secondary)]');
    const ytd = yearTotals(months, 2026, 11);
    expect(cells(row('Income'))[13].textContent).toBe('$110,000');
    expect(cells(row('Saved'))[13].textContent).toBe('$33,000');
    expect(ytd.saved).toBe(33000);
    expect(cells(row('Savings rate'))[13].textContent).toBe('30.0%');
  });

  it('inProgressMonthHasNoRolling', () => {
    renderTable(data());
    const rolling = cells(row('Rolling 12 mo'));
    expect(rolling[12].textContent).toBe('—'); // Dec
    expect(rolling[11].textContent).not.toBe('—'); // Nov
    expect(rolling[13].textContent).toBe(rolling[11].textContent); // YTD = last finished
  });

  it('headerLinksOnlyForTransactionMonths', () => {
    renderTable(data([month('2026-02', 9000, 8000, 'backfill'), month('2026-03', 0, 0, 'none')]));
    const jan = screen.getByRole('columnheader', { name: /Jan/ });
    expect(within(jan).getByRole('link')).toHaveAttribute('href', '/analytics?at=2026-01');
    const feb = screen.getByRole('columnheader', { name: /Feb/ });
    expect(within(feb).queryByRole('link')).toBeNull();
    const mar = screen.getByRole('columnheader', { name: /Mar/ });
    expect(within(mar).queryByRole('link')).toBeNull();
  });

  it('amountsGreenInRedOut', () => {
    renderTable(data([month('2026-04', 5000, 6000)]));
    expect(cells(row('Income'))[1].style.color).toBe('var(--green)');
    expect(cells(row('Spending'))[1].style.color).toBe('var(--red)');
    expect(cells(row('Saved'))[1].style.color).toBe('var(--green)');
    expect(cells(row('Saved'))[4].style.color).toBe('var(--red)');
  });

  it('lastYearRowOmittedWithoutData', () => {
    renderTable(data().filter((m) => m.month.startsWith('2026')));
    expect(screen.queryByRole('row', { name: /2025 rate/ })).toBeNull();
  });

  it('januaryYtdShowsDashes', () => {
    render(
      <CashFlowTable
        finished={0}
        hrefFor={(m) => `/analytics?at=${m}`}
        inProgress="2026-01"
        months={data()}
        year={2026}
      />
    );
    for (const name of [
      'Income',
      'Spending',
      'Saved',
      'Savings rate',
      '2025 rate',
      'Rolling 12 mo',
    ]) {
      expect(cells(row(name))[13].textContent).toBe('—');
    }
  });

  it('lastYearRowShowsRate', () => {
    renderTable(data());
    expect(cells(row('2025 rate'))[1].textContent).toBe('10.0%');
  });
});
