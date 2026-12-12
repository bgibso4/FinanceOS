import { describe, it, expect } from 'vitest';
import { accountOptions, groupCounts } from '@/components/transactions/filter-options';

describe('accountOptions', () => {
  const accounts = [
    { id: 'b', name: 'Brokerage', isActive: true },
    { id: 'a', name: 'Amex', isActive: true },
    { id: 'o', name: 'Old Card', isActive: false },
    { id: 'z', name: 'Zero Card', isActive: false },
  ];

  it('closed accounts show when counted or selected', () => {
    expect(accountOptions(accounts, { o: 3 }, [])).toEqual([
      { id: 'a', name: 'Amex', count: 0 },
      { id: 'b', name: 'Brokerage', count: 0 },
      { id: 'o', name: 'Old Card (closed)', count: 3 },
    ]);
    expect(accountOptions(accounts, {}, ['z']).map((o) => o.name)).toEqual([
      'Amex',
      'Brokerage',
      'Zero Card (closed)',
    ]);
  });
});

describe('groupCounts', () => {
  it('group counts add up children', () => {
    const categories = [
      { id: 'food', name: 'Food', type: 'expense', parentId: null },
      { id: 'cafe', name: 'Cafe', type: 'expense', parentId: 'food' },
      { id: 'bars', name: 'Bars', type: 'expense', parentId: 'food' },
      { id: 'pay', name: 'Pay', type: 'income' },
    ];
    const counts = { food: 1, cafe: 2, bars: 4, uncategorized: 5 };
    expect(groupCounts(categories, counts)).toEqual({
      food: 7,
      cafe: 2,
      bars: 4,
      pay: 0,
      uncategorized: 5,
    });
  });
});
