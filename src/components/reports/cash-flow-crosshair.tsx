import type { CSSProperties } from 'react';
import { fmtMoney } from '@/lib/currency';
import { fmtCalendarDay } from '@/lib/dates';
import { fmtRate, rateTone } from './cash-flow-format';

/** One month column: this year's figures, last year's same month, and the rolling rate. */
export type ChartColumn = {
  month: string; // 'YYYY-MM'
  rate: number | null;
  lastRate: number | null;
  rolling: number | null;
  saved: number | null;
  inProgress: boolean;
  clickable: boolean;
};

/** The card's fixed width, so the chart can flip it left before it is drawn. */
export const TIP_WIDTH = 184;

function Row({
  swatch,
  label,
  value,
  tone,
}: {
  swatch?: CSSProperties;
  label: string;
  value: string;
  tone: string;
}) {
  return (
    <div data-row className="flex justify-between gap-4 leading-[1.7] text-[var(--text-secondary)]">
      <span className="inline-flex items-center">
        {swatch && <i className="mr-1.5 inline-block h-2 w-2 rounded-[2px]" style={swatch} />}
        {label}
      </span>
      <b className="font-mono font-semibold" style={{ color: tone }}>
        {value}
      </b>
    </div>
  );
}

/** The crosshair's card: the month, this year's and last year's rate, rolling 12, and saved. */
export function CrosshairCard({
  column: c,
  year,
  thisYearSwatch,
  lastYearSwatch,
  left,
  visible,
}: {
  column: ChartColumn;
  year: number;
  thisYearSwatch: CSSProperties;
  /** The legend's last-year swatch; without one the last-year row is left out. */
  lastYearSwatch?: CSSProperties;
  left: number;
  visible: boolean;
}) {
  return (
    <div
      aria-hidden={!visible}
      className="pointer-events-none absolute top-1 whitespace-nowrap rounded-[10px] border border-[var(--border-hover)] bg-[var(--bg-card)] px-3 py-[9px] text-xs shadow-[0_6px_20px_rgba(0,0,0,0.08)] transition-opacity duration-[120ms] motion-reduce:transition-none"
      role="tooltip"
      style={{ left, width: TIP_WIDTH, opacity: visible ? 1 : 0 }}
    >
      <div className="mb-[5px] font-semibold text-[var(--text-primary)]">
        {fmtCalendarDay(`${c.month}-01`, { month: 'short', year: 'numeric' })}
        {c.inProgress && ' · in progress'}
      </div>
      <Row
        label={String(year)}
        swatch={thisYearSwatch}
        tone={rateTone(c.rate)}
        value={fmtRate(c.rate)}
      />
      {lastYearSwatch && (
        <Row
          label={String(year - 1)}
          swatch={lastYearSwatch}
          tone={rateTone(c.lastRate)}
          value={fmtRate(c.lastRate)}
        />
      )}
      <Row
        label="Rolling 12 mo"
        swatch={{ background: 'var(--text-secondary)', height: 1.5, borderRadius: 0 }}
        tone={rateTone(c.rolling)}
        value={fmtRate(c.rolling)}
      />
      {c.saved !== null && (
        <div className="mt-[5px] border-t border-[var(--border)] pt-1">
          <Row label="Saved" tone={rateTone(c.saved)} value={fmtMoney(c.saved)} />
        </div>
      )}
    </div>
  );
}
