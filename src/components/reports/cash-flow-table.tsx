import Link from 'next/link';
import { cn } from '@/lib/cn';
import { fmtMoney } from '@/lib/currency';
import { fmtCalendarDay } from '@/lib/dates';
import {
  monthsOfYear,
  rolling12,
  savingsRate,
  yearTotals,
  type CashFlowMonth,
} from '@/lib/cash-flow';
import { fmtRate, rateTone } from './cash-flow-format';

const NOT_KNOWN = '—';
const NONE = '·';
const GREEN = 'var(--green)';
const RED = 'var(--red)';
const MUTED = 'var(--text-muted)';

type Cell = { text: string; tone?: string; bold?: boolean };

const known = (m: CashFlowMonth | undefined): m is CashFlowMonth => !!m && m.source !== 'none';
const signTone = (v: number) => (v >= 0 ? GREEN : RED);

const money = (v: number, tone: string): Cell => ({ text: fmtMoney(v), tone });
const rate = (v: number | null, bold = false): Cell => ({
  text: fmtRate(v),
  tone: rateTone(v),
  bold,
});

/** An outside-budget amount: "·" for none, "—" when the month isn't built from transactions. */
function outsideCell(m: CashFlowMonth | undefined, value: number | undefined): Cell {
  if (m?.source !== 'transactions') return { text: NOT_KNOWN, tone: MUTED };
  return value ? { text: fmtMoney(value), tone: MUTED } : { text: NONE, tone: MUTED };
}

const dash: Cell = { text: NOT_KNOWN, tone: MUTED };

/**
 * One year of cash flow, January to December then year to date. Month headers link to
 * `hrefFor(month)` where the month is built from transactions. The in-progress month is shaded,
 * left out of YTD (`finished` months count) and has no rolling value, as in the chart.
 */
export function CashFlowTable({
  year,
  months,
  inProgress,
  finished,
  hrefFor,
}: {
  year: number;
  months: CashFlowMonth[];
  inProgress: string | null;
  finished: number;
  hrefFor: (month: string) => string;
}) {
  const slots = monthsOfYear(months, year);
  const lastYear = monthsOfYear(months, year - 1);
  const keyOf = (i: number) => `${year}-${String(i + 1).padStart(2, '0')}`;
  const ytd = yearTotals(months, year, finished);
  const ytdRows = slots.filter((m, i) => i < finished && known(m));

  const showIncomeOutside = slots.some((m) => m?.source === 'transactions' && m.incomeOutside);
  const showSpendingOutside = slots.some(
    (m) => m?.source === 'backfill' || (m?.source === 'transactions' && m.spendingOutside)
  );
  const showLastYear = lastYear.some(known);

  // rolling12 doesn't know today: the in-progress month and later get no value.
  const rollingAt = (i: number) =>
    inProgress === null || keyOf(i) < inProgress ? rolling12(months, keyOf(i)) : null;

  const sumOutside = (pick: (m: CashFlowMonth) => number): Cell => {
    if (ytdRows.length === 0) return dash;
    const total = ytdRows.reduce((s, m) => s + (m?.source === 'transactions' ? pick(m) : 0), 0);
    return total ? { text: fmtMoney(total), tone: MUTED } : { text: NONE, tone: MUTED };
  };

  const rows: {
    key: string;
    label: string;
    muted?: boolean;
    bold?: boolean;
    month: (i: number) => Cell;
    ytd: Cell;
  }[] = [
    {
      key: 'income',
      label: 'Income',
      month: (i) => (known(slots[i]) ? money(slots[i]!.income, GREEN) : dash),
      ytd: money(ytd.income, GREEN),
    },
    ...(showIncomeOutside
      ? [
          {
            key: 'income-outside',
            label: '↳ Outside budget',
            muted: true,
            month: (i: number) => outsideCell(slots[i], slots[i]?.incomeOutside),
            ytd: sumOutside((m) => m.incomeOutside),
          },
        ]
      : []),
    {
      key: 'spending',
      label: 'Spending',
      month: (i) => (known(slots[i]) ? money(slots[i]!.spending, RED) : dash),
      ytd: money(ytd.spending, RED),
    },
    ...(showSpendingOutside
      ? [
          {
            key: 'spending-outside',
            label: '↳ Outside budget',
            muted: true,
            month: (i: number) => outsideCell(slots[i], slots[i]?.spendingOutside),
            ytd: sumOutside((m) => m.spendingOutside),
          },
        ]
      : []),
    {
      key: 'saved',
      label: 'Saved',
      month: (i) =>
        known(slots[i])
          ? money(
              slots[i]!.income - slots[i]!.spending,
              signTone(slots[i]!.income - slots[i]!.spending)
            )
          : dash,
      ytd: money(ytd.saved, signTone(ytd.saved)),
    },
    {
      key: 'rate',
      label: 'Savings rate',
      bold: true,
      month: (i) =>
        known(slots[i]) ? rate(savingsRate(slots[i]!.income, slots[i]!.spending), true) : dash,
      ytd: rate(ytd.rate, true),
    },
    ...(showLastYear
      ? [
          {
            key: 'last-year-rate',
            label: `${year - 1} rate`,
            muted: true,
            month: (i: number) => {
              const m = lastYear[i];
              return known(m) ? { ...rate(savingsRate(m.income, m.spending)), tone: MUTED } : dash;
            },
            ytd: { ...rate(yearTotals(months, year - 1, finished).rate), tone: MUTED },
          },
        ]
      : []),
    {
      key: 'rolling',
      label: 'Rolling 12 mo',
      muted: true,
      month: (i) => ({ text: fmtRate(rollingAt(i)), tone: MUTED }),
      ytd: { text: fmtRate(finished > 0 ? rollingAt(finished - 1) : null), tone: MUTED },
    },
  ];

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-[var(--bg-tertiary)]">
          <tr>
            <th className="sticky left-0 bg-[var(--bg-tertiary)] px-3 py-2 text-left font-semibold text-[var(--text-secondary)]">
              {year}
            </th>
            {slots.map((m, i) => {
              const month = keyOf(i);
              const label = fmtCalendarDay(`${month}-01`, { month: 'short' });
              return (
                <th
                  key={month}
                  className={cn(
                    'whitespace-nowrap px-3 py-2 text-right font-semibold text-[var(--text-secondary)]',
                    month === inProgress && 'bg-[var(--bg-secondary)]'
                  )}
                >
                  {m?.source === 'transactions' ? (
                    <Link className="hover:underline" href={hrefFor(month)}>
                      {label}
                    </Link>
                  ) : (
                    label
                  )}
                  {month === inProgress && (
                    <div className="text-[10px] font-normal text-[var(--text-muted)]">
                      in progress
                    </div>
                  )}
                </th>
              );
            })}
            <th className="whitespace-nowrap px-3 py-2 text-right font-semibold text-[var(--text-secondary)]">
              {finished === 12 ? 'Full year' : 'YTD'}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border)]">
          {rows.map((r) => (
            <tr key={r.key}>
              <td
                className={cn(
                  'sticky left-0 whitespace-nowrap bg-[var(--bg-primary)] px-3 py-2',
                  r.muted
                    ? 'pl-6 text-[var(--text-muted)]'
                    : 'font-medium text-[var(--text-primary)]',
                  r.bold && 'font-bold'
                )}
              >
                {r.label}
              </td>
              {slots.map((_, i) => {
                const c = r.month(i);
                return (
                  <td
                    key={keyOf(i)}
                    className={cn(
                      'whitespace-nowrap px-3 py-2 text-right font-mono',
                      c.bold && 'font-bold',
                      keyOf(i) === inProgress && 'bg-[var(--bg-secondary)]'
                    )}
                    style={{ color: c.tone }}
                  >
                    {c.text}
                  </td>
                );
              })}
              <td
                className={cn(
                  'whitespace-nowrap px-3 py-2 text-right font-mono font-semibold',
                  r.ytd.bold && 'font-bold'
                )}
                style={{ color: r.ytd.tone }}
              >
                {r.ytd.text}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
