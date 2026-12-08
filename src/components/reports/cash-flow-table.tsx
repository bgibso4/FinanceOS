import Link from 'next/link';
import { cn } from '@/lib/cn';
import { fmtMoney } from '@/lib/currency';
import { fmtCalendarDay } from '@/lib/dates';
import {
  hasYearData,
  yearColumns,
  yearTotals,
  type CashFlowMonth,
  type YearColumn,
} from '@/lib/cash-flow';
import { fmtRate, rateTone } from './cash-flow-format';

const NOT_KNOWN = '—';
const NONE = '·';
const GREEN = 'var(--green)';
const RED = 'var(--red)';
const MUTED = 'var(--text-muted)';

type Cell = { text: string; tone?: string; bold?: boolean };

const signTone = (v: number) => (v >= 0 ? GREEN : RED);

const money = (v: number, tone: string): Cell => ({ text: fmtMoney(v), tone });
const rate = (v: number | null, bold = false): Cell => ({
  text: fmtRate(v),
  tone: rateTone(v),
  bold,
});

const dash: Cell = { text: NOT_KNOWN, tone: MUTED };

/** An outside-budget amount: "·" for none, "—" when the month isn't built from transactions. */
function outsideCell(m: CashFlowMonth | null, pick: (m: CashFlowMonth) => number): Cell {
  if (m?.source !== 'transactions') return dash;
  const value = pick(m);
  return value ? { text: fmtMoney(value), tone: MUTED } : { text: NONE, tone: MUTED };
}

/** A month's amount, or "—" when the month has no data. */
const amount = (c: YearColumn, pick: (m: CashFlowMonth) => number, tone: string): Cell =>
  c.data ? money(pick(c.data), tone) : dash;

/**
 * One year of cash flow, January to December then year to date. Month headers link to
 * `hrefFor(month)` where the month is built from transactions. The in-progress month is shaded,
 * left out of YTD (`finished` months count) and has no rolling value, as in the chart. With no
 * finished month yet (January) the YTD column is all "—".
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
  const columns = yearColumns(months, year, inProgress);
  const ytd = yearTotals(months, year, finished);
  const ytdRows = columns.slice(0, finished).flatMap((c) => (c.data ? [c.data] : []));
  /** The YTD cell, or "—" before the year has a finished month. */
  const ytdCell = (cell: Cell): Cell => (finished === 0 ? dash : cell);

  const showIncomeOutside = columns.some(
    (c) => c.data?.source === 'transactions' && c.data.incomeOutside
  );
  const showSpendingOutside = columns.some(
    (c) =>
      c.data?.source === 'backfill' || (c.data?.source === 'transactions' && c.data.spendingOutside)
  );
  const showLastYear = hasYearData(months, year - 1);

  const sumOutside = (pick: (m: CashFlowMonth) => number): Cell => {
    if (ytdRows.length === 0) return dash;
    const total = ytdRows.reduce((s, m) => s + (m.source === 'transactions' ? pick(m) : 0), 0);
    return total ? { text: fmtMoney(total), tone: MUTED } : { text: NONE, tone: MUTED };
  };

  const rows: {
    key: string;
    label: string;
    muted?: boolean;
    bold?: boolean;
    month: (c: YearColumn) => Cell;
    ytd: Cell;
  }[] = [
    {
      key: 'income',
      label: 'Income',
      month: (c) => amount(c, (m) => m.income, GREEN),
      ytd: ytdCell(money(ytd.income, GREEN)),
    },
    ...(showIncomeOutside
      ? [
          {
            key: 'income-outside',
            label: '↳ Outside budget',
            muted: true,
            month: (c: YearColumn) => outsideCell(c.data, (m) => m.incomeOutside),
            ytd: sumOutside((m) => m.incomeOutside),
          },
        ]
      : []),
    {
      key: 'spending',
      label: 'Spending',
      month: (c) => amount(c, (m) => m.spending, RED),
      ytd: ytdCell(money(ytd.spending, RED)),
    },
    ...(showSpendingOutside
      ? [
          {
            key: 'spending-outside',
            label: '↳ Outside budget',
            muted: true,
            month: (c: YearColumn) => outsideCell(c.data, (m) => m.spendingOutside),
            ytd: sumOutside((m) => m.spendingOutside),
          },
        ]
      : []),
    {
      key: 'saved',
      label: 'Saved',
      month: (c) => (c.saved === null ? dash : money(c.saved, signTone(c.saved))),
      ytd: ytdCell(money(ytd.saved, signTone(ytd.saved))),
    },
    {
      key: 'rate',
      label: 'Savings rate',
      bold: true,
      month: (c) => (c.data ? rate(c.rate, true) : dash),
      ytd: ytdCell(rate(ytd.rate, true)),
    },
    ...(showLastYear
      ? [
          {
            key: 'last-year-rate',
            label: `${year - 1} rate`,
            muted: true,
            month: (c: YearColumn) => ({ ...rate(c.lastRate), tone: MUTED }),
            ytd: ytdCell({ ...rate(yearTotals(months, year - 1, finished).rate), tone: MUTED }),
          },
        ]
      : []),
    {
      key: 'rolling',
      label: 'Rolling 12 mo',
      muted: true,
      month: (c) => ({ text: fmtRate(c.rolling), tone: MUTED }),
      ytd: { text: fmtRate(finished > 0 ? columns[finished - 1].rolling : null), tone: MUTED },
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
            {columns.map((c) => {
              const label = fmtCalendarDay(`${c.month}-01`, { month: 'short' });
              return (
                <th
                  key={c.month}
                  className={cn(
                    'whitespace-nowrap px-3 py-2 text-right font-semibold text-[var(--text-secondary)]',
                    c.inProgress && 'bg-[var(--bg-secondary)]'
                  )}
                >
                  {c.data?.source === 'transactions' ? (
                    <Link className="hover:underline" href={hrefFor(c.month)}>
                      {label}
                    </Link>
                  ) : (
                    label
                  )}
                  {c.inProgress && (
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
              {columns.map((col) => {
                const c = r.month(col);
                return (
                  <td
                    key={col.month}
                    className={cn(
                      'whitespace-nowrap px-3 py-2 text-right font-mono',
                      c.bold && 'font-bold',
                      col.inProgress && 'bg-[var(--bg-secondary)]'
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
