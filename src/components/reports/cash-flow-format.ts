import { fmtPct } from '@/components/investments/format';

/** `30.0%`, `−11.8%`; "—" when there is no rate. */
export const fmtRate = (rate: number | null): string =>
  rate === null ? '—' : fmtPct(rate * 100, { plus: false });

/** Green at or above zero, red below; muted when unknown. */
export const rateTone = (v: number | null): string =>
  v === null ? 'var(--text-muted)' : v >= 0 ? 'var(--green)' : 'var(--red)';
