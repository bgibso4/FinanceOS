import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { NextRequest } from 'next/server';
import { setupTestDb, teardownTestDb, resetTestDb } from '../../helpers/db';
import {
  createAccountData,
  createCategoryData,
  createTransactionData,
} from '../../helpers/factories';
import type { CashFlowMonth, CashFlowResponse } from '@/lib/cash-flow';

let testPrisma: PrismaClient;
vi.mock('@/lib/prisma', () => ({
  get prisma() {
    return testPrisma;
  },
}));

import { dashboardAnalytics } from '@/lib/analytics';
import { GET } from '@/app/api/reports/cash-flow/route';

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const get = (query: string) =>
  GET(new NextRequest(`http://localhost/api/reports/cash-flow${query}`));
const load = async (year = 2026): Promise<CashFlowResponse> => (await get(`?year=${year}`)).json();
const monthOf = (data: CashFlowResponse, month: string) =>
  data.months.find((m) => m.month === month) as CashFlowMonth;

const snapshot = (month: string, incomeTotal: number, spendingTotal: number) =>
  testPrisma.monthlySnapshot.create({
    data: {
      month,
      incomeTotal,
      spendingTotal,
      savingsTotal: incomeTotal - spendingTotal,
      savingsRatePct: 0,
      categoryTotals: '{}',
      merchantTotals: '{}',
    },
  });

describe('GET /api/reports/cash-flow', () => {
  beforeAll(async () => {
    testPrisma = await setupTestDb();
  });
  afterAll(async () => {
    await teardownTestDb();
  });

  beforeEach(async () => {
    await resetTestDb();
    await testPrisma.userSettings.create({ data: { baseCurrency: 'USD' } });
    await testPrisma.account.create({ data: createAccountData({ id: 'usd', currency: 'USD' }) });
  });

  const seedOctober = async () => {
    const groceries = await testPrisma.category.create({
      data: createCategoryData({ name: 'Groceries', type: 'expense' }),
    });
    const salary = await testPrisma.category.create({
      data: createCategoryData({ name: 'Salary', type: 'income' }),
    });
    await testPrisma.transaction.createMany({
      data: [
        createTransactionData('usd', {
          date: day('2026-10-10'),
          amount: -100,
          categoryId: groceries.id,
        }),
        createTransactionData('usd', {
          date: day('2026-10-12'),
          amount: -1440,
          categoryId: groceries.id,
          isOutsideBudget: true,
        }),
        createTransactionData('usd', {
          date: day('2026-10-01'),
          amount: 5000,
          categoryId: salary.id,
        }),
      ],
    });
    return { groceries, salary };
  };

  it('outsideSplitOut', async () => {
    await seedOctober();
    const oct = monthOf(await load(), '2026-10');
    expect(oct).toMatchObject({
      spending: 1540,
      spendingOutside: 1440,
      income: 5000,
      incomeOutside: 0,
      source: 'transactions',
    });
  });

  it('reconcilesWithDashboard', async () => {
    const { groceries, salary } = await seedOctober();
    await testPrisma.account.create({
      data: { ...createAccountData({ id: 'inv' }), trackingMode: 'balance_only' },
    });
    const purchase = createTransactionData('usd', {
      date: day('2026-09-05'),
      amount: -200,
      categoryId: groceries.id,
    });
    await testPrisma.transaction.createMany({
      data: [
        purchase,
        createTransactionData('usd', {
          date: day('2026-09-09'),
          amount: 60,
          categoryId: groceries.id,
          isOffset: true,
          linkedTransactionId: purchase.id,
        }),
        createTransactionData('usd', {
          date: day('2026-09-15'),
          amount: -900,
          categoryId: groceries.id,
          isOutsideBudget: true,
        }),
        createTransactionData('usd', {
          date: day('2026-09-01'),
          amount: 4000,
          categoryId: salary.id,
        }),
        createTransactionData('inv', {
          date: day('2026-09-02'),
          amount: -777,
          categoryId: groceries.id,
        }),
        createTransactionData('usd', {
          date: day('2026-11-03'),
          amount: -321,
          categoryId: groceries.id,
        }),
        createTransactionData('usd', {
          date: day('2026-11-04'),
          amount: 3000,
          categoryId: salary.id,
        }),
      ],
    });

    const data = await load();
    for (const [month, last] of [
      ['2026-09', 30],
      ['2026-10', 31],
      ['2026-11', 30],
    ] as const) {
      const dash = await dashboardAnalytics(
        testPrisma,
        { startDate: `${month}-01`, endDate: `${month}-${last}` },
        day(`${month}-01`),
        new Date(`${month}-${last}T23:59:59.999Z`)
      );
      const m = monthOf(data, month);
      expect(m.spending - m.spendingOutside).toBeCloseTo(dash.netCashflow.spending, 6);
    }
  });

  it('coversRollingWindow', async () => {
    const { months } = await load();
    expect(months).toHaveLength(35);
    expect(months[0].month).toBe('2024-02');
    expect(months[34].month).toBe('2026-12');
    expect(months.map((m) => m.month)).toEqual([...months.map((m) => m.month)].sort());
    expect(months.every((m) => m.source === 'none' && m.income === 0 && m.spending === 0)).toBe(
      true
    );
  });

  it('backfillOnlyWhenNoTransactions', async () => {
    await seedOctober();
    await snapshot('2026-10', 1, 2);
    await snapshot('2025-03', 7295, 6880);
    const data = await load();
    expect(monthOf(data, '2026-10')).toMatchObject({ spending: 1540, source: 'transactions' });
    expect(monthOf(data, '2025-03')).toEqual({
      month: '2025-03',
      income: 7295,
      incomeOutside: 0,
      spending: 6880,
      spendingOutside: 0,
      source: 'backfill',
    });
  });

  it('zeroSnapshotIsNone', async () => {
    await snapshot('2025-03', 0, 0);
    expect(monthOf(await load(), '2025-03').source).toBe('none');
  });

  it('minYearFromEarliestData', async () => {
    expect((await load()).minYear).toBeNull();
    await seedOctober();
    expect((await load()).minYear).toBe(2026);
    // Older rows that do not count must not move the first year
    await testPrisma.account.create({
      data: { ...createAccountData({ id: 'inv' }), trackingMode: 'balance_only' },
    });
    await testPrisma.transaction.createMany({
      data: [
        createTransactionData('inv', { date: day('2023-05-01'), amount: -10 }),
        createTransactionData('usd', { date: day('2023-06-01'), amount: -10, isTransfer: true }),
        createTransactionData('usd', { date: day('2023-07-01'), amount: -10, isSplitParent: true }),
      ],
    });
    expect((await load()).minYear).toBe(2026);
    await snapshot('2025-03', 7295, 6880);
    await snapshot('2024-06', 0, 0);
    expect((await load()).minYear).toBe(2025);
  });

  it('returnsTarget', async () => {
    expect((await load()).targetPct).toBeNull();
    await testPrisma.userSettings.updateMany({ data: { savingsTargetPct: 30 } });
    expect((await load()).targetPct).toBe(30);
  });

  it('rejectsBadYear', async () => {
    expect((await get('?year=abc')).status).toBe(400);
    expect((await get('?year=1800')).status).toBe(400);
  });
});
