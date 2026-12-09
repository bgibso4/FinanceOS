import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { CashFlowChart } from '@/components/reports/cash-flow-chart';
import type { CashFlowMonth, MonthSource } from '@/lib/cash-flow';

const MARK_KEY = 'financeos-cash-flow-last-year-mark';

const month = (
  key: string,
  income: number,
  spending: number,
  source: MonthSource = 'transactions'
): CashFlowMonth => ({
  month: key,
  income,
  incomeOutside: 0,
  spending,
  spendingOutside: 0,
  source,
});

const yearOf = (year: number, income: number, spending: number, source: MonthSource) =>
  Array.from({ length: 12 }, (_, i) =>
    month(`${year}-${String(i + 1).padStart(2, '0')}`, income, spending, source)
  );

/** 2025 at 10% every month; 2026 at 30% through Nov, Dec in progress. */
function data(overrides: CashFlowMonth[] = []): CashFlowMonth[] {
  const base = [
    ...yearOf(2025, 8000, 7200, 'transactions'),
    ...yearOf(2026, 8000, 5600, 'transactions'),
  ];
  return base.map((m) => overrides.find((o) => o.month === m.month) ?? m);
}

// jsdom has no layout: the chart falls back to 1000px wide, so the plot spans 44…990 and each
// month column is 78.83px wide. Column centres sit at 44 + (i + 0.5) × 78.83.
const columnX = (i: number) => 44 + (i + 0.5) * ((1000 - 44 - 10) / 12);

function renderChart(props: Partial<Parameters<typeof CashFlowChart>[0]> = {}) {
  const onMonthClick = vi.fn();
  const view = render(
    <CashFlowChart
      inProgress="2026-12"
      months={data()}
      targetPct={30}
      year={2026}
      onMonthClick={onMonthClick}
      {...props}
    />
  );
  return { ...view, onMonthClick, plot: screen.getByTestId('cash-flow-plot') };
}

/** The value printed beside `label` in the crosshair card. */
const cardValue = (label: string) =>
  within(screen.getByRole('tooltip')).getByText(label).closest('[data-row]')?.querySelector('b')
    ?.textContent;

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe('CashFlowChart', () => {
  it('markSwitchRemembered', () => {
    const first = renderChart();
    expect(screen.getByRole('radio', { name: 'Last year: paired bar' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    fireEvent.click(screen.getByRole('radio', { name: 'Last year: dot' }));
    expect(localStorage.getItem(MARK_KEY)).toBe('dot');
    expect(screen.getByTestId('last-year-dot-2025-06')).toBeInTheDocument();
    first.unmount();

    renderChart();
    expect(screen.getByRole('radio', { name: 'Last year: dot' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    expect(screen.getByTestId('last-year-dot-2025-06')).toBeInTheDocument();
    expect(screen.queryByTestId('last-year-bar-2025-06')).toBeNull();
  });

  it('hidesLastYearWhenNone', () => {
    renderChart({ year: 2025, inProgress: null, months: yearOf(2025, 8000, 7200, 'transactions') });
    const legend = screen.getByTestId('cash-flow-legend');
    expect(within(legend).getByText('2025')).toBeInTheDocument();
    expect(within(legend).queryByText('2024')).toBeNull();
    expect(screen.queryByTestId(/^last-year-/)).toBeNull();
    // With nothing to pair with, this year's bar is a full single bar centred on its column.
    const bar = screen.getByTestId('bar-2025-06');
    const centre = Number(bar.getAttribute('x')) + Number(bar.getAttribute('width')) / 2;
    expect(centre).toBeCloseTo(columnX(5), 1);
  });

  it('noTargetNoLine', () => {
    const { unmount } = renderChart();
    expect(screen.getByText('30% target')).toBeInTheDocument();
    unmount();

    renderChart({ targetPct: null });
    expect(screen.queryByText(/target/i)).toBeNull();
  });

  it('crosshairShowsMonthCard', () => {
    const { plot } = renderChart();
    fireEvent.pointerMove(plot, { clientX: columnX(5), pointerType: 'mouse' });
    const card = screen.getByRole('tooltip');
    expect(within(card).getByText('Jun 2026')).toBeInTheDocument();
    expect(cardValue('2026')).toBe('30.0%');
    expect(cardValue('2025')).toBe('10.0%');
    // Jul–Dec 2025 save 6 × 800, Jan–Jun 2026 save 6 × 2,400, on 96,000 of income.
    expect(cardValue('Rolling 12 mo')).toBe('20.0%');
    expect(cardValue('Saved')).toBe('$2,400');
  });

  it('noRollingForInProgressMonth', () => {
    const { plot } = renderChart();
    fireEvent.pointerMove(plot, { clientX: columnX(11), pointerType: 'mouse' });
    expect(within(screen.getByRole('tooltip')).getByText(/Dec 2026/)).toHaveTextContent(
      'in progress'
    );
    expect(cardValue('Rolling 12 mo')).toBe('—');
    expect(screen.getByTestId('bar-2026-12')).toHaveAttribute('opacity', '0.35');
  });

  it('noIncomeMonthHasNoBar', () => {
    const { plot } = renderChart({ months: data([month('2026-03', 0, 500)]) });
    expect(screen.queryByTestId('bar-2026-03')).toBeNull();
    expect(screen.getByTestId('bar-2026-04')).toBeInTheDocument();
    fireEvent.pointerMove(plot, { clientX: columnX(2), pointerType: 'mouse' });
    expect(cardValue('2026')).toBe('—');
    expect(cardValue('Saved')).toBe('−$500');
  });

  it('barBelowFloorPrintsItsValue', () => {
    renderChart({ months: data([month('2026-04', 1000, 3500)]) });
    expect(screen.getByText('−250.0%')).toBeInTheDocument();
  });

  it('clickOpensOnlyTransactionMonths', () => {
    const { plot, onMonthClick } = renderChart({
      months: data([month('2026-02', 8000, 5600, 'backfill')]),
    });
    fireEvent.click(plot, { clientX: columnX(5) });
    expect(onMonthClick).toHaveBeenCalledWith('2026-06');
    onMonthClick.mockClear();
    fireEvent.click(plot, { clientX: columnX(1) });
    expect(onMonthClick).not.toHaveBeenCalled();
  });

  it('touchTapShowsThenOpens', () => {
    const { plot, onMonthClick } = renderChart();
    const tap = () => {
      fireEvent.pointerDown(plot, { clientX: columnX(5), pointerType: 'touch' });
      fireEvent.click(plot, { clientX: columnX(5) });
    };
    tap();
    expect(onMonthClick).not.toHaveBeenCalled();
    expect(within(screen.getByRole('tooltip')).getByText('Jun 2026')).toBeInTheDocument();
    tap();
    expect(onMonthClick).toHaveBeenCalledWith('2026-06');
  });

  it('mouseLeaveHidesCard', () => {
    const { plot } = renderChart();
    fireEvent.pointerMove(plot, { clientX: columnX(5), pointerType: 'mouse' });
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    fireEvent.pointerLeave(plot, { pointerType: 'mouse' });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('touchDismissesOutsideColumnsOrChart', () => {
    const { plot } = renderChart();
    const tap = (el: Element, clientX: number) => {
      fireEvent.pointerDown(el, { clientX, pointerType: 'touch' });
      fireEvent.click(el, { clientX });
    };
    tap(plot, columnX(5));
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    tap(plot, 10); // the axis gutter, outside any column
    expect(screen.queryByRole('tooltip')).toBeNull();

    tap(plot, columnX(5));
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    tap(document.body, 0);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});
