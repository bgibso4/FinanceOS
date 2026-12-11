import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { NextRequest } from 'next/server';
import { setupTestDb, teardownTestDb, resetTestDb } from '../../helpers/db';
import {
  day,
  seedInvestmentAccount,
  seedBalance,
  seedPrice,
  seedSecurity,
  seedSnapshot,
  testServices,
} from '../../helpers/investments';
import { BalanceSource, Pricing, SecurityType } from '@/lib/investments/codes';
import { manualHoldingSecurityId } from '@/lib/investments/entered-balances';
import type { SecurityListItem } from '@/lib/investments/security-list';
import {
  planFrom,
  planInputs,
  type InvestPlan,
  type PlanRow,
} from '@/lib/investments/targets/plan';
import type { TargetSettingsView } from '@/lib/investments/targets/settings';

let testPrisma: PrismaClient;
vi.mock('@/lib/prisma', () => ({
  get prisma() {
    return testPrisma;
  },
}));
vi.mock('@/lib/investments/services', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/investments/services')>()),
  getInvestmentServices: vi.fn(),
}));

import { getInvestmentServices } from '@/lib/investments/services';
import { GET as getTargets } from '@/app/api/investments/targets/route';
import { GET as getSecurities } from '@/app/api/investments/securities/route';

type Ready = Extract<InvestPlan, { ready: true }>;

/** What the browser does: fetch the view and the securities, then plan on them. */
const ready = async (query: string): Promise<Ready> => {
  const params = new URLSearchParams(query);
  const view = (await (
    await getTargets(new NextRequest('http://localhost/api/investments/targets'))
  ).json()) as TargetSettingsView;
  const { securities } = (await (await getSecurities()).json()) as {
    securities: SecurityListItem[];
  };
  const inputs = planInputs(view, securities, { assignments: {}, inTargets: {} }, '2026-10-12');
  return planFrom(inputs, view, Number(params.get('amount') ?? 0), params.has('sells')) as Ready;
};
const rowOf = (p: Ready, name: string) => p.rows.find((r) => r.name === name) as PlanRow;

let services: ReturnType<typeof testServices>['services'];

/** Stocks 100% split by region; US 50 / Developed 50 / Emerging none. Returns the ids. */
async function stocksOnly(buy: { us?: string; dev?: string } = {}) {
  const setup = await services.targets.setup();
  const stocks = setup.classes.find((c) => c.name === 'Stocks')!;
  await services.targets.save({
    section: 'classes',
    items: setup.classes.map((c) => ({ ...c, pct: c.id === stocks.id ? 100 : 0 })),
  });
  const region = (name: string) => setup.regions.find((r) => r.name === name)!;
  await services.targets.save({
    section: 'regions',
    items: setup.regions.map((r) => ({
      ...r,
      buySecurityId:
        r.name === 'US'
          ? (buy.us ?? null)
          : r.name === 'Developed ex-US'
            ? (buy.dev ?? null)
            : null,
    })),
  });
  await services.targets.save({
    section: 'countries',
    items: [
      { name: 'A', weightPct: 50, regionId: region('US').id },
      { name: 'B', weightPct: 50, regionId: region('Developed ex-US').id },
    ],
  });
  return { stocks, us: region('US'), dev: region('Developed ex-US'), setup };
}

async function hold(
  accountId: string,
  value: number,
  assign: { classId?: string | null; regionId?: string | null } = {},
  over: Parameters<typeof seedSecurity>[1] = {}
) {
  const s = await seedSecurity(testPrisma, {
    priceSymbol: null,
    name: `Fund ${Math.random()}`,
    ...over,
  });
  await testPrisma.security.update({
    where: { id: s.id },
    data: { targetClassId: assign.classId ?? null, targetRegionId: assign.regionId ?? null },
  });
  await seedSnapshot(testPrisma, {
    accountId,
    securityId: s.id,
    date: '2026-10-09',
    quantity: value,
    price: 1,
  });
  await seedPrice(testPrisma, s.id, '2026-10-09', 1);
  return s;
}

const buyFund = async (price: number, date = '2026-10-09', over = {}) => {
  const s = await seedSecurity(testPrisma, { priceSymbol: null, name: `Buy ${price}`, ...over });
  await testPrisma.security.update({ where: { id: s.id }, data: { userAdded: true } });
  await seedPrice(testPrisma, s.id, date, price);
  return s;
};

describe('plan inputs from the targets view', () => {
  beforeAll(async () => {
    testPrisma = await setupTestDb();
  });
  afterAll(async () => {
    await teardownTestDb();
  });
  beforeEach(async () => {
    await resetTestDb();
    services = testServices(testPrisma).services;
    vi.mocked(getInvestmentServices).mockResolvedValue(services);
  });

  it('buys toward targets across accounts', async () => {
    const usBuy = await buyFund(50);
    const devBuy = await buyFund(40);
    const { stocks, us, dev } = await stocksOnly({ us: usBuy.id, dev: devBuy.id });
    const a = await seedInvestmentAccount(testPrisma, { name: 'A' });
    const b = await seedInvestmentAccount(testPrisma, { name: 'B' });
    await hold(a.id, 600, { classId: stocks.id, regionId: us.id });
    await hold(b.id, 200, { classId: stocks.id, regionId: us.id });
    await hold(b.id, 200, { classId: stocks.id, regionId: dev.id });

    const p = await ready('?amount=1000');
    expect(p.countedTotal).toBe(1000);
    expect(p.accountsCounted).toBe(2);
    expect(rowOf(p, 'US')).toMatchObject({
      current: 800,
      currentPct: 0.8,
      targetPct: 0.5,
      trade: 200,
      afterPct: 0.5,
      shares: 4,
    });
    expect(rowOf(p, 'Developed ex-US')).toMatchObject({
      current: 200,
      trade: 800,
      afterPct: 0.5,
      shares: 20,
    });
    expect(rowOf(p, 'Emerging')).toMatchObject({ trade: 0, shares: null, fund: null });
    expect(rowOf(p, 'US').fund).toMatchObject({ price: 50, priceDate: '2026-10-09', stale: false });
    expect(p.pricesAsOf).toBe('2026-10-09');
    expect(p.leftOut).toEqual([]);
  });

  it('converts a CAD holding', async () => {
    const { stocks, us } = await stocksOnly();
    const a = await seedInvestmentAccount(testPrisma, { currency: 'CAD' });
    await hold(a.id, 1000, { classId: stocks.id, regionId: us.id }, { currency: 'CAD' });
    await testPrisma.exchangeRate.create({
      data: { fromCurrency: 'CAD', toCurrency: 'USD', date: day('2026-10-09'), rate: 0.75 },
    });
    const p = await ready('');
    expect(rowOf(p, 'US').current).toBe(750);
    expect(p.countedTotal).toBe(750);
    expect(p.rates).toEqual([{ currency: 'CAD', rate: 0.75 }]);
  });

  it('prices shares of a CAD buy-with fund through the CAD rate', async () => {
    const usBuy = await buyFund(40, '2026-10-09', { currency: 'CAD' });
    const { stocks, us } = await stocksOnly({ us: usBuy.id });
    const a = await seedInvestmentAccount(testPrisma);
    await hold(a.id, 1000, { classId: stocks.id, regionId: us.id });
    await testPrisma.exchangeRate.create({
      data: { fromCurrency: 'CAD', toCurrency: 'USD', date: day('2026-10-09'), rate: 0.8 },
    });
    // US target is 50% of 3000 = 1500 against 1000 held, so the gap is 500.
    const p = await ready('?amount=2000');
    const row = rowOf(p, 'US');
    expect(row.trade).toBe(500);
    // 500 USD / 0.8 = 625 CAD; 625 / 40 = 15.625 shares
    expect(row.shares).toBe(15.625);
    expect(row.fund).toMatchObject({ currency: 'CAD', price: 40 });
    expect(p.rates).toEqual([{ currency: 'CAD', rate: 0.8 }]);
  });

  it('lists what is left out and does not count it', async () => {
    const { stocks, us } = await stocksOnly();
    const a = await seedInvestmentAccount(testPrisma, { name: 'Main' });
    const off = await seedInvestmentAccount(testPrisma, { name: 'Off' });
    await testPrisma.account.update({ where: { id: off.id }, data: { inTargets: false } });
    const manual = await seedInvestmentAccount(testPrisma, {
      name: 'Typed',
      balanceSource: BalanceSource.Manual,
    });
    await hold(a.id, 100, { classId: stocks.id, regionId: us.id });
    await hold(a.id, 30);
    await hold(a.id, 20, { classId: stocks.id });
    await hold(a.id, 10, { classId: null, regionId: us.id });
    await hold(a.id, 5, {}, { type: SecurityType.Cash, name: 'Cash' });
    await hold(off.id, 70);
    const mirror = await testPrisma.security.create({
      data: {
        id: manualHoldingSecurityId(manual.id),
        name: 'Typed',
        type: 'other',
        currency: 'USD',
        pricing: Pricing.None,
      },
    });
    await seedSnapshot(testPrisma, {
      accountId: manual.id,
      securityId: mirror.id,
      date: '2026-10-09',
      quantity: 1,
      price: 40,
    });

    const p = await ready('?amount=100');
    const count = (reason: string) => p.leftOut.filter((l) => l.reason === reason);
    expect(count('account_excluded')).toEqual([
      { label: 'Off', reason: 'account_excluded', value: 70, accountId: off.id, securityId: null },
    ]);
    expect(count('balance_only')).toEqual([
      {
        label: 'Typed',
        reason: 'balance_only',
        value: 40,
        accountId: manual.id,
        securityId: null,
      },
    ]);
    expect(count('cash')).toHaveLength(1);
    expect(
      count('not_counted')
        .map((l) => l.value)
        .sort()
    ).toEqual([10, 20, 30]);
    expect(p.countedTotal).toBe(100);
    expect(p.accountsCounted).toBe(1);
  });

  it('a balance with no holdings is left out', async () => {
    const { stocks, us } = await stocksOnly();
    const a = await seedInvestmentAccount(testPrisma, { name: 'Main' });
    const savings = await seedInvestmentAccount(testPrisma, { name: 'Savings' });
    const off = await seedInvestmentAccount(testPrisma, { name: 'Off' });
    await testPrisma.account.update({ where: { id: off.id }, data: { inTargets: false } });
    await hold(a.id, 100, { classId: stocks.id, regionId: us.id });
    await seedBalance(testPrisma, savings.id, '2026-10-08', 56113.5);
    await seedBalance(testPrisma, off.id, '2026-10-08', 900);

    const p = await ready('');
    expect(p.leftOut).toEqual(
      expect.arrayContaining([
        {
          label: 'Savings',
          reason: 'balance_only',
          value: 56113.5,
          accountId: savings.id,
          securityId: null,
        },
        {
          label: 'Off',
          reason: 'account_excluded',
          value: 900,
          accountId: off.id,
          securityId: null,
        },
      ])
    );
    expect(p.countedTotal).toBe(100);
    expect(p.accountsCounted).toBe(1);
  });

  it('rates cover a currency only a non-held security uses', async () => {
    await stocksOnly();
    await buyFund(10, '2026-10-09', { currency: 'EUR' });
    await testPrisma.exchangeRate.create({
      data: { fromCurrency: 'EUR', toCurrency: 'USD', date: day('2026-10-09'), rate: 1.1 },
    });
    const view = (await (
      await getTargets(new NextRequest('http://localhost/api/investments/targets'))
    ).json()) as TargetSettingsView;
    expect(view.rates.EUR).toBe(1.1);
    expect(view.rates.USD).toBe(1);
  });

  it('the view lists holdings for left-out accounts too', async () => {
    const off = await seedInvestmentAccount(testPrisma, { name: 'Off' });
    await testPrisma.account.update({ where: { id: off.id }, data: { inTargets: false } });
    const s = await hold(off.id, 70);
    const view = (await (
      await getTargets(new NextRequest('http://localhost/api/investments/targets'))
    ).json()) as TargetSettingsView;
    expect(view.holdings).toEqual([
      expect.objectContaining({ accountId: off.id, securityId: s.id, valueBase: 70 }),
    ]);
  });
});
