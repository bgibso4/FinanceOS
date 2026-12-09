import { describe, it, expect } from 'vitest';
import {
  FLOOR,
  barRect,
  columnAt,
  columnCenter,
  linePath,
  rateScale,
  tipLeft,
  type Frame,
} from '@/components/reports/cash-flow-geometry';

const f: Frame = { width: 620, height: 300, left: 10, right: 10, top: 20, bottom: 30 };

describe('cash-flow geometry', () => {
  it('clampsBelowFloor', () => {
    const s = rateScale([0.2], f);
    expect(s.y(-1.5)).toBe(s.y(-1));
    expect(s.y(FLOOR)).toBe(f.height - f.bottom);
  });

  it('scaleGrowsAboveDefaultTop', () => {
    expect(rateScale([0.2, 1.2], f).hi).toBe(1.2);
    expect(rateScale([0.2, null], f).hi).toBe(0.8);
    expect(rateScale([0.2], f).y(0.8)).toBe(f.top);
  });

  it('columnAtEdges', () => {
    expect(columnAt(f.left, f)).toBe(0);
    expect(columnAt(f.width - f.right - 0.01, f)).toBe(11);
    expect(columnAt(f.left - 1, f)).toBeNull();
    expect(columnAt(f.width - f.right, f)).toBeNull();
    expect(columnCenter(0, f)).toBe(f.left + 25);
  });

  it('pairedBarsSitEitherSide', () => {
    const s = rateScale([0.2], f);
    const c = columnCenter(3, f);
    const ty = barRect(0.2, 3, 'thisYear', f, s);
    const ly = barRect(0.2, 3, 'lastYear', f, s);
    expect(ty.x).toBeGreaterThan(c);
    expect(ly.x + ly.width).toBeLessThan(c);
    expect(ty.width).toBe(15);
    expect(barRect(0.2, 3, 'single', f, s).width).toBe(25);
  });

  it('negativeBarHangsFromZero', () => {
    const s = rateScale([0.2], f);
    const neg = barRect(-0.5, 0, 'single', f, s);
    expect(neg.y).toBe(s.y(0));
    expect(neg.height).toBeCloseTo(s.y(-0.5) - s.y(0));
    const deep = barRect(-3, 0, 'single', f, s);
    expect(deep.y + deep.height).toBeCloseTo(s.y(FLOOR));
    expect(barRect(0.2, 0, 'single', f, s).y + barRect(0.2, 0, 'single', f, s).height).toBeCloseTo(
      s.y(0)
    );
    expect(barRect(0, 0, 'single', f, s).height).toBe(1.5);
  });

  it('linePathBreaksAtNull', () => {
    const s = rateScale([0.3], f);
    const d = linePath([0.1, null, 0.2, 0.3], f, s);
    expect(d.match(/M/g)).toHaveLength(2);
    expect(d.match(/L/g)).toHaveLength(1);
  });

  it('tipFlipsAtRightEdge', () => {
    expect(tipLeft(100, 120, f)).toBe(108);
    expect(tipLeft(580, 120, f)).toBe(580 - 8 - 120);
  });
});
