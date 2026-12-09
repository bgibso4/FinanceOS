import { roundPx } from '@/lib/svg-number';

/** Margins around the plot: it spans x ∈ [left, width − right], y ∈ [top, height − bottom]. */
export type Frame = {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
};
export const FLOOR = -1; // −100%
export const DEFAULT_TOP = 0.8; // +80%
export const COLUMNS = 12;
const MIN_BAR = 1.5;
const PAIR_GAP = 3;
const PAIR_BAR = { share: 0.3, max: 26 };
const SINGLE_BAR = { share: 0.5, max: 40 };

export type Scale = { lo: number; hi: number; y: (rate: number) => number };
export type Slot = 'single' | 'thisYear' | 'lastYear';

const columnWidth = (f: Frame) => (f.width - f.left - f.right) / COLUMNS;

/** −100% to the larger of +80% and the highest rate; `y` clamps its input to that range. */
export function rateScale(rates: (number | null)[], f: Frame): Scale {
  const hi = Math.max(DEFAULT_TOP, ...rates.filter((v): v is number => v !== null));
  const lo = FLOOR;
  const plot = f.height - f.top - f.bottom;
  return {
    lo,
    hi,
    y: (rate) => f.top + ((hi - Math.min(Math.max(rate, lo), hi)) / (hi - lo)) * plot,
  };
}

export const columnCenter = (i: number, f: Frame): number => f.left + (i + 0.5) * columnWidth(f);

/** The month column (0–11) under x, or null outside the plot. */
export function columnAt(x: number, f: Frame): number | null {
  if (x < f.left || x >= f.width - f.right) return null;
  return Math.floor((x - f.left) / columnWidth(f));
}

/** Bars hang from the zero line: up for a gain, down (to at most the floor) for a loss. */
export function barRect(
  rate: number,
  i: number,
  slot: Slot,
  f: Frame,
  s: Scale
): { x: number; y: number; width: number; height: number } {
  const col = columnWidth(f);
  const size = slot === 'single' ? SINGLE_BAR : PAIR_BAR;
  const width = Math.min(size.share * col, size.max);
  const c = columnCenter(i, f);
  const x =
    slot === 'single'
      ? c - width / 2
      : slot === 'thisYear'
        ? c + PAIR_GAP / 2
        : c - PAIR_GAP / 2 - width;
  const zero = s.y(0);
  const end = s.y(rate);
  const height = Math.max(Math.abs(end - zero), MIN_BAR);
  return { x, y: rate >= 0 ? zero - height : zero, width, height };
}

/** A line through the month centres; a null starts a new subpath. */
export function linePath(rates: (number | null)[], f: Frame, s: Scale): string {
  let d = '';
  let pen = false;
  rates.forEach((rate, i) => {
    if (rate === null) {
      pen = false;
      return;
    }
    d += `${pen ? 'L' : 'M'}${roundPx(columnCenter(i, f))},${roundPx(s.y(rate))}`;
    pen = true;
  });
  return d;
}

/** Tooltip left edge: right of the crosshair, flipping left when it would pass the plot's edge. */
export function tipLeft(center: number, tipWidth: number, f: Frame, gap = 8): number {
  const right = center + gap;
  return right + tipWidth > f.width - f.right ? center - gap - tipWidth : right;
}
