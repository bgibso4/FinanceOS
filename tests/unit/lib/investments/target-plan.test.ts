import { describe, it, expect } from 'vitest';
import type { TargetSetup } from '@/lib/investments/targets/allocation';
import {
  planFrom,
  type InvestPlan,
  type PlanHolding,
  type PlanInputs,
  type PlanQuote,
  type PlanRow,
} from '@/lib/investments/targets/plan';

type Ready = Extract<InvestPlan, { ready: true }>;

const US = 'stocks:us';
const DEV = 'stocks:dev';

/** Stocks 100% split by region; US 50 / Developed 50 / Emerging none. */
const setupOf = (buy: { us?: string; dev?: string } = {}, over: Partial<TargetSetup> = {}) =>
  ({
    classes: [{ id: 'stocks', name: 'Stocks', pct: 100, splitByRegion: true, buySecurityId: null }],
    regions: [
      { id: 'us', name: 'US', tiltPct: 0, buySecurityId: buy.us ?? null },
      { id: 'dev', name: 'Developed ex-US', tiltPct: 0, buySecurityId: buy.dev ?? null },
      { id: 'em', name: 'Emerging', tiltPct: 0, buySecurityId: null },
    ],
    countries: [
      { weightPct: 50, regionId: 'us' },
      { weightPct: 50, regionId: 'dev' },
    ],
    ...over,
  }) satisfies TargetSetup;

const inputs = (over: Partial<PlanInputs> = {}): PlanInputs => ({
  baseCurrency: 'USD',
  rates: {},
  accounts: [{ id: 'a', name: 'A', inTargets: true }],
  holdings: [],
  assignments: {},
  quotes: {},
  today: '2026-10-09',
  ...over,
});

const holding = (
  accountId: string,
  securityId: string,
  valueBase: number,
  over: Partial<PlanHolding> = {}
): PlanHolding => ({
  accountId,
  securityId,
  kind: 'security',
  label: `Fund ${securityId}`,
  currency: 'USD',
  valueBase,
  ...over,
});

const quote = (
  securityId: string,
  price: number | null,
  priceDate: string | null = '2026-10-09',
  over: Partial<PlanQuote> = {}
): PlanQuote => ({
  securityId,
  ticker: securityId.toUpperCase(),
  name: `Name ${securityId}`,
  currency: 'USD',
  price,
  priceDate,
  ...over,
});

const ready = (i: PlanInputs, setup: TargetSetup = setupOf(), amount = 0, sells = false): Ready =>
  planFrom(i, setup, amount, sells) as Ready;
const rowOf = (p: Ready, name: string) => p.rows.find((r) => r.name === name) as PlanRow;

describe('planFrom', () => {
  it('buys toward targets across accounts', () => {
    const p = ready(
      inputs({
        accounts: [
          { id: 'a', name: 'A', inTargets: true },
          { id: 'b', name: 'B', inTargets: true },
        ],
        holdings: [holding('a', 'u1', 600), holding('b', 'u2', 200), holding('b', 'd1', 200)],
        assignments: { u1: US, u2: US, d1: DEV },
        quotes: { usbuy: quote('usbuy', 50), devbuy: quote('devbuy', 40) },
      }),
      setupOf({ us: 'usbuy', dev: 'devbuy' }),
      1000
    );
    expect(p.countedTotal).toBe(1000);
    expect(p.accountsCounted).toBe(2);
    expect(rowOf(p, 'US')).toMatchObject({
      current: 800,
      currentPct: 0.8,
      targetPct: 0.5,
      trade: 200,
      afterPct: 0.5,
      shares: 4,
      sellAcross: [],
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

  it('converts a CAD holding', () => {
    const p = ready(
      inputs({
        rates: { CAD: 0.75 },
        holdings: [holding('a', 'u1', 750, { currency: 'CAD' })],
        assignments: { u1: US },
      })
    );
    expect(rowOf(p, 'US').current).toBe(750);
    expect(p.countedTotal).toBe(750);
    expect(p.rates).toEqual([{ currency: 'CAD', rate: 0.75 }]);
  });

  it('reports no rates when everything is in the base currency', () => {
    const p = ready(inputs({ holdings: [holding('a', 'u1', 1000)], assignments: { u1: US } }));
    expect(p.rates).toEqual([]);
  });

  it('prices shares of a CAD buy-with fund through the CAD rate', () => {
    const p = ready(
      inputs({
        rates: { CAD: 0.8 },
        holdings: [holding('a', 'u1', 1000)],
        assignments: { u1: US },
        quotes: { usbuy: quote('usbuy', 40, '2026-10-09', { currency: 'CAD' }) },
      }),
      setupOf({ us: 'usbuy' }),
      2000
    );
    const row = rowOf(p, 'US');
    expect(row.trade).toBe(500);
    // 500 USD / 0.8 = 625 CAD; 625 / 40 = 15.625 shares
    expect(row.shares).toBe(15.625);
    expect(row.fund).toMatchObject({ currency: 'CAD', price: 40 });
    expect(p.rates).toEqual([{ currency: 'CAD', rate: 0.8 }]);
  });

  it('lists what is left out and does not count it', () => {
    const p = ready(
      inputs({
        accounts: [
          { id: 'a', name: 'Main', inTargets: true },
          { id: 'off', name: 'Off', inTargets: false },
          { id: 'typed', name: 'Typed', inTargets: true },
        ],
        holdings: [
          holding('a', 'u1', 100),
          holding('a', 'x1', 30),
          holding('a', 'x2', 20),
          holding('a', 'x3', 10),
          holding('a', 'cash', 5, { kind: 'cash', label: 'Cash' }),
          holding('off', 'o1', 70),
          holding('typed', 'mirror', 40, { kind: 'account', label: 'Typed' }),
        ],
        assignments: { u1: US, x2: null },
      }),
      setupOf(),
      100
    );
    const count = (reason: string) => p.leftOut.filter((l) => l.reason === reason);
    expect(count('account_excluded')).toEqual([
      { label: 'Off', reason: 'account_excluded', value: 70, accountId: 'off', securityId: null },
    ]);
    expect(count('balance_only')).toEqual([
      { label: 'Typed', reason: 'balance_only', value: 40, accountId: 'typed', securityId: null },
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

  it('labels cash by currency and carries ids for keys', () => {
    const p = ready(
      inputs({
        accounts: [{ id: 'a', name: 'Questrade RRSP', inTargets: true }],
        rates: { CAD: 0.75 },
        holdings: [
          holding('a', 'cad', 5, { kind: 'cash', label: 'Cash', currency: 'CAD' }),
          holding('a', 'usd', 7, { kind: 'cash', label: 'Cash' }),
        ],
      })
    );
    const cash = p.leftOut.filter((l) => l.reason === 'cash');
    expect(cash.map((c) => c.label).sort()).toEqual([
      'Cash (CAD) · Questrade RRSP',
      'Cash · Questrade RRSP',
    ]);
    expect(cash.map((c) => c.securityId).sort()).toEqual(['cad', 'usd']);
    expect(cash.every((c) => c.accountId === 'a')).toBe(true);
  });

  it('gives no shares without a price yet', () => {
    const p = ready(
      inputs({
        holdings: [holding('a', 'u1', 100)],
        assignments: { u1: US },
        quotes: { nopx: quote('nopx', null, null) },
      }),
      setupOf({ dev: 'nopx' }),
      100
    );
    const row = rowOf(p, 'Developed ex-US');
    expect(row.trade).toBeGreaterThan(0);
    expect(row.shares).toBeNull();
    expect(row.fund).toMatchObject({ price: null, priceDate: null, stale: false });
    expect(p.pricesAsOf).toBeNull();
  });

  it('marks a price stale after three days', () => {
    const p = ready(
      inputs({
        quotes: {
          old: quote('old', 10, '2026-10-05'),
          fresh: quote('fresh', 10, '2026-10-07'),
        },
      }),
      setupOf({ us: 'old', dev: 'fresh' }),
      100
    );
    expect(rowOf(p, 'US').fund!.stale).toBe(true);
    expect(rowOf(p, 'Developed ex-US').fund!.stale).toBe(false);
    expect(p.pricesAsOf).toBe('2026-10-05');
  });

  it('is not ready without targets', () => {
    const none = setupOf();
    none.classes[0].pct = 0;
    expect(planFrom(inputs(), none, 100, false)).toEqual({
      ready: false,
      reason: 'no_class_targets',
    });
    expect(planFrom(inputs(), setupOf({}, { countries: [] }), 100, false)).toEqual({
      ready: false,
      reason: 'no_country_weights',
    });
  });

  it('not ready on a bad tilt', () => {
    const setup = setupOf();
    setup.regions[0].tiltPct = 80;
    expect(planFrom(inputs(), setup, 0, false)).toEqual({ ready: false, reason: 'bad_tilt' });
  });

  it('rejects a bad amount', () => {
    for (const bad of [-5, NaN, Infinity]) {
      expect(() => planFrom(inputs(), setupOf(), bad, false)).toThrow(RangeError);
    }
  });

  it('a draft assignment counts a fund', () => {
    const base = inputs({ holdings: [holding('a', 'u1', 100)], assignments: {} });
    expect(ready(base).countedTotal).toBe(0);
    const drafted = ready({ ...base, assignments: { u1: US } });
    expect(drafted.countedTotal).toBe(100);
    expect(drafted.leftOut).toEqual([]);
  });

  it('an unticked account is left out', () => {
    const p = ready(
      inputs({
        accounts: [{ id: 'a', name: 'A', inTargets: false }],
        holdings: [holding('a', 'u1', 100)],
        assignments: { u1: US },
      })
    );
    expect(p.countedTotal).toBe(0);
    expect(p.leftOut).toEqual([
      { label: 'A', reason: 'account_excluded', value: 100, accountId: 'a', securityId: null },
    ]);
  });

  it('sell shares when one fund is held', () => {
    const p = ready(
      inputs({
        accounts: [
          { id: 'a', name: 'A', inTargets: true },
          { id: 'b', name: 'B', inTargets: true },
        ],
        holdings: [holding('a', 'u1', 500), holding('b', 'u1', 200), holding('b', 'd1', 200)],
        assignments: { u1: US, d1: DEV },
        quotes: { u1: quote('u1', 20) },
      }),
      setupOf(),
      0,
      true
    );
    // 900 counted; US target 450 against 700 → sell 250 → 12.5 shares
    expect(rowOf(p, 'US')).toMatchObject({ trade: -250, shares: 12.5, sellAcross: ['Fund u1'] });
  });

  it('sell from one fund with no price names it without shares', () => {
    const p = ready(
      inputs({
        holdings: [holding('a', 'u1', 700), holding('a', 'd1', 200)],
        assignments: { u1: US, d1: DEV },
      }),
      setupOf(),
      0,
      true
    );
    expect(rowOf(p, 'US')).toMatchObject({ trade: -250, shares: null, sellAcross: ['Fund u1'] });
  });

  it('leaves out nothing worth $0', () => {
    const p = ready(
      inputs({
        accounts: [
          { id: 'a', name: 'A', inTargets: true },
          { id: 'typed', name: 'Typed', inTargets: true },
        ],
        holdings: [
          holding('a', 'u1', 100),
          holding('a', 'cash', 0.004, { kind: 'cash', label: 'Cash' }),
          holding('a', 'cad', 7, { kind: 'cash', label: 'Cash', currency: 'CAD' }),
          holding('typed', 'mirror', 0, { kind: 'account', label: 'Typed' }),
        ],
        assignments: { u1: US },
      })
    );
    expect(p.leftOut.map((l) => l.label)).toEqual(['Cash (CAD) · A']);
  });

  it('sell across several funds names them, largest first', () => {
    const p = ready(
      inputs({
        holdings: [holding('a', 'u1', 100), holding('a', 'u2', 600), holding('a', 'd1', 200)],
        assignments: { u1: US, u2: US, d1: DEV },
        quotes: { u1: quote('u1', 10), u2: quote('u2', 10) },
      }),
      setupOf(),
      0,
      true
    );
    const row = rowOf(p, 'US');
    expect(row.trade).toBeLessThan(0);
    expect(row.shares).toBeNull();
    expect(row.sellAcross).toEqual(['Fund u2', 'Fund u1']);
  });

  it('stale after three days by the given today', () => {
    const quotes = { f: quote('f', 10, '2026-10-05') };
    const at = (today: string) =>
      rowOf(ready(inputs({ quotes, today }), setupOf({ us: 'f' }), 100), 'US').fund!.stale;
    expect(at('2026-10-08')).toBe(false);
    expect(at('2026-10-09')).toBe(true);
  });
});
