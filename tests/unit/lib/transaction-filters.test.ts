import { describe, it, expect } from 'vitest';
import { filterWhere, parseAmountQuery, searchWhere } from '@/lib/transaction-filters';

describe('parseAmountQuery', () => {
  it('parses amounts as people type them', () => {
    expect(parseAmountQuery('43')).toEqual({ min: 43, max: 44 });
    expect(parseAmountQuery('$43.20')).toEqual({ min: 43.195, max: 43.205 });
    expect(parseAmountQuery('-43.2')).toEqual({ min: 43.195, max: 43.205 });
    expect(parseAmountQuery('1,284.37')).toEqual({ min: 1284.365, max: 1284.375 });
  });

  it('not a number is text only', () => {
    for (const q of ['amazon', '43.205', '4.3.2', '']) expect(parseAmountQuery(q)).toBeNull();
  });
});

describe('searchWhere', () => {
  it('matches merchant and note, plus amount when numeric', () => {
    expect(searchWhere('43').OR).toHaveLength(4);
    expect(searchWhere('lamp').OR).toHaveLength(2);
  });
});

describe('filterWhere with q', () => {
  it('search sits beside the Uncategorized OR', () => {
    const where = filterWhere({ q: 'amazon', categories: ['uncategorized'] });
    expect(where.OR).toBeDefined();
    expect((where.AND as { OR: unknown[] }[])[0].OR).toBeDefined();
  });
});
