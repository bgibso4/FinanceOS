import { MINUS } from '@/lib/currency';
import type { LeftOutReason, PlanRate, PlanRow } from '@/lib/investments/targets/plan';

/** Drift within this many points of target reads "on target". */
export const DRIFT_BAND_PTS = 5;
/** Drift bars reach their full half-width at this many points. */
export const DRIFT_SCALE_PTS = 45;

/** How far a target has drifted: now minus target, in percentage points. */
export const driftPts = (row: PlanRow): number => (row.currentPct - row.targetPct) * 100;

/** "on target" within the band, else "+42.3" / "−33.1". */
export function driftText(pts: number): string {
  if (Math.abs(pts) <= DRIFT_BAND_PTS) return 'on target';
  return `${pts > 0 ? '+' : MINUS}${Math.abs(pts).toFixed(1)}`;
}

/** "1,000" or "$1,000" as 1000; empty, invalid or negative text is null. */
export function parseAmount(text: string): number | null {
  const t = text.replace(/[$,\s]/g, '');
  return /^(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : null;
}

/** "Stocks · US" for a row of a class split by region, else the class name. */
export const rowTag = (row: PlanRow): string =>
  row.className ? `${row.className} · ${row.name}` : row.name;

const LEFT_OUT_TEXT: Record<LeftOutReason, string> = {
  account_excluded: 'Account left out',
  balance_only: 'Balance only, no funds to count',
  cash: 'Cash waiting to be invested',
  not_counted: 'Not counted toward a target',
};
export const leftOutText = (reason: LeftOutReason): string => LEFT_OUT_TEXT[reason];

/** One line for each target set that doesn't add to 100 (to 2 places). */
export function scaleNotes(totals: { countryWeightPct: number; classPct: number }): string[] {
  const off = (n: number) => Math.abs(n - 100) > 0.005;
  const notes: string[] = [];
  if (off(totals.countryWeightPct))
    notes.push(
      `Your country weights add to ${totals.countryWeightPct.toFixed(2)}%; scaled to 100%.`
    );
  if (off(totals.classPct))
    notes.push(`Your class targets add to ${totals.classPct.toFixed(2)}%; scaled to 100%.`);
  return notes;
}

/** "CAD converted at 0.72." with the rate to 4 significant digits, trailing zeros trimmed. */
export const rateNote = ({ currency, rate }: PlanRate): string =>
  `${currency} converted at ${Number(rate.toPrecision(4))}.`;
