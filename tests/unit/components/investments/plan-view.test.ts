import { describe, it, expect } from 'vitest';
import {
  driftPts,
  driftText,
  leftOutText,
  parseAmount,
  rateNote,
  rowTag,
  scaleNotes,
} from '@/components/investments/plan-view';
import type { PlanRow } from '@/lib/investments/targets/plan';

const row = (className: string | null, name: string) => ({ className, name }) as PlanRow;

describe('parseAmount', () => {
  it('strips $ and commas', () => {
    expect(parseAmount('1,000')).toBe(1000);
    expect(parseAmount('$1,000')).toBe(1000);
    expect(parseAmount(' $ 2,500.50 ')).toBe(2500.5);
  });
  it('is null for empty, negative or invalid text', () => {
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('-5')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
  });
});

describe('rowTag', () => {
  it('joins class and region, or shows the class alone', () => {
    expect(rowTag(row('Stocks', 'US'))).toBe('Stocks · US');
    expect(rowTag(row(null, 'Fixed income'))).toBe('Fixed income');
  });
});

describe('leftOutText', () => {
  it('words every reason', () => {
    expect(leftOutText('account_excluded')).toBe('Account left out');
    expect(leftOutText('balance_only')).toBe('Balance only, no funds to count');
    expect(leftOutText('cash')).toBe('Cash waiting to be invested');
    expect(leftOutText('not_counted')).toBe('Not counted toward a target');
  });
});

describe('scaleNotes', () => {
  it('notes a total that is not 100', () => {
    expect(scaleNotes({ countryWeightPct: 99.34, classPct: 100 })).toEqual([
      'Your country weights add to 99.34%; scaled to 100%.',
    ]);
    expect(scaleNotes({ countryWeightPct: 100, classPct: 95 })).toEqual([
      'Your class targets add to 95.00%; scaled to 100%.',
    ]);
  });
  it('says nothing at 100', () => {
    expect(scaleNotes({ countryWeightPct: 100.001, classPct: 100 })).toEqual([]);
  });
});

describe('rateNote', () => {
  it('shows 4 significant digits with trailing zeros trimmed', () => {
    expect(rateNote({ currency: 'CAD', rate: 0.72 })).toBe('CAD converted at 0.72.');
    expect(rateNote({ currency: 'CAD', rate: 0.723456 })).toBe('CAD converted at 0.7235.');
    expect(rateNote({ currency: 'GBP', rate: 1.2701 })).toBe('GBP converted at 1.27.');
  });
});

describe('drift', () => {
  it('is now minus target, in points', () => {
    expect(driftPts({ currentPct: 0.75, targetPct: 0.45 } as PlanRow)).toBeCloseTo(30);
  });
  it('reads on target within 5 points, else signed to one place', () => {
    expect(driftText(4.99)).toBe('on target');
    expect(driftText(-5)).toBe('on target');
    expect(driftText(5.01)).toBe('+5.0');
    expect(driftText(-33.1)).toBe('−33.1');
  });
});
