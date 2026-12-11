// Pure plan math: no Prisma, no server imports, no clock. The browser runs it on unsaved drafts.
import { addDays, isoDay, utcDay } from '../dates';
import type { HoldingKind } from '../holdings-view';
import { roundCents } from '../money';
import type { SecurityListItem } from '../security-list';
import {
  finalTargets,
  planTrades,
  targetKey,
  targetTotals,
  tiltProblem,
  type TargetSetup,
} from './allocation';
import type { TargetSettingsView } from './settings';

/** A price is stale when it is more than this many days older than today. */
const STALE_AFTER_DAYS = 3;

export type LeftOutReason = 'account_excluded' | 'balance_only' | 'cash' | 'not_counted';
export type LeftOutItem = {
  accountId: string;
  /** Null for account-level items (a left-out account, a balance with no holdings). */
  securityId: string | null;
  label: string;
  reason: LeftOutReason;
  value: number;
};

/** One unit of `currency` in the base currency, for the notes under the plan. */
export type PlanRate = { currency: string; rate: number };

export type PlanHolding = {
  accountId: string;
  securityId: string;
  kind: HoldingKind;
  label: string;
  currency: string;
  valueBase: number;
};
export type PlanQuote = {
  securityId: string;
  ticker: string;
  name: string;
  currency: string;
  price: number | null;
  priceDate: string | null;
};
/** `stale`: priceDate is more than three days before today. */
export type PlanFund = PlanQuote & { stale: boolean };

export type PlanInputs = {
  baseCurrency: string;
  /** One unit of the currency, in base. Base itself may be left out. */
  rates: Record<string, number>;
  accounts: { id: string; name: string; inTargets: boolean }[];
  holdings: PlanHolding[];
  /** securityId → target key; null or missing means not counted. */
  assignments: Record<string, string | null>;
  quotes: Record<string, PlanQuote>;
  /** YYYY-MM-DD, browser-local. */
  today: string;
};

export type PlanRow = {
  key: string;
  name: string;
  className: string | null;
  fund: PlanFund | null;
  current: number;
  currentPct: number;
  targetPct: number;
  trade: number;
  afterPct: number;
  shares: number | null;
  /** On a sell, labels of the funds held toward the target, largest first; shares only for one. */
  sellAcross: string[];
};

export type InvestPlan =
  | {
      ready: true;
      baseCurrency: string;
      amount: number;
      sells: boolean;
      countedTotal: number;
      accountsCounted: number;
      rows: PlanRow[];
      leftOut: LeftOutItem[];
      rates: PlanRate[];
      totals: { countryWeightPct: number; classPct: number };
      pricesAsOf: string | null;
    }
  | { ready: false; reason: 'no_class_targets' | 'no_country_weights' | 'bad_tilt' };

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const fraction = (part: number, whole: number) => (whole > 0 ? part / whole : 0);

/** Turns an amount and the investing targets into the funds to buy (and sell). */
export function planFrom(
  inputs: PlanInputs,
  setup: TargetSetup,
  amountIn: number,
  sells: boolean
): InvestPlan {
  if (!Number.isFinite(amountIn) || amountIn < 0) {
    throw new RangeError('Amount must be a number of zero or more');
  }
  const amount = roundCents(amountIn);
  const { baseCurrency, rates, holdings, assignments, quotes } = inputs;
  const rateOf = (currency: string) => (currency === baseCurrency ? 1 : (rates[currency] ?? 1));
  /** An amount in base, expressed in `currency`. */
  const fromBase = (value: number, currency: string) => value / rateOf(currency);

  const totals = targetTotals(setup);
  const final = finalTargets(setup);
  if (Math.abs(sum(final.map((f) => f.target)) - 1) > 1e-6) {
    return {
      ready: false,
      reason: totals.classPct > 0 ? 'no_country_weights' : 'no_class_targets',
    };
  }
  if (tiltProblem(setup)) return { ready: false, reason: 'bad_tilt' };

  const staleBefore = isoDay(addDays(utcDay(inputs.today), -STALE_AFTER_DAYS));
  const accountById = new Map(inputs.accounts.map((a) => [a.id, a]));
  const leftOut: LeftOutItem[] = [];
  const balanceOnly = new Set(holdings.filter((h) => h.kind === 'account').map((h) => h.accountId));
  /** Counted holdings per target key, valued in base. */
  const heldBy = new Map(final.map((f) => [f.key, [] as PlanHolding[]]));
  const currentOf = new Map(final.map((f) => [f.key, 0]));

  for (const account of inputs.accounts.filter((a) => !a.inTargets)) {
    const own = holdings.filter((h) => h.accountId === account.id);
    if (own.length) {
      leftOut.push({
        accountId: account.id,
        securityId: null,
        label: account.name,
        reason: 'account_excluded',
        value: roundCents(sum(own.map((h) => h.valueBase))),
      });
    }
  }
  for (const h of holdings) {
    const account = accountById.get(h.accountId);
    if (!account?.inTargets) continue;
    const item = {
      accountId: account.id,
      securityId: h.securityId,
      value: roundCents(h.valueBase),
    };
    if (h.kind === 'account') {
      leftOut.push({ ...item, securityId: null, label: account.name, reason: 'balance_only' });
      continue;
    }
    if (h.kind === 'cash') {
      const name = h.currency === baseCurrency ? h.label : `${h.label} (${h.currency})`;
      leftOut.push({ ...item, label: `${name} · ${account.name}`, reason: 'cash' });
      continue;
    }
    const key = assignments[h.securityId] ?? null;
    if (key === null || !heldBy.has(key)) {
      leftOut.push({ ...item, label: `${h.label} · ${account.name}`, reason: 'not_counted' });
      continue;
    }
    heldBy.get(key)!.push(h);
    currentOf.set(key, currentOf.get(key)! + h.valueBase);
  }

  const current = new Map([...currentOf].map(([k, v]) => [k, roundCents(v)]));
  const countedTotal = roundCents(sum([...current.values()]));
  const trades = planTrades(
    final.map((f) => ({ key: f.key, current: current.get(f.key)!, target: f.target })),
    amount,
    sells
  );

  const fundOf = (securityId: string | null): PlanFund | null => {
    const q = securityId ? quotes[securityId] : undefined;
    if (!q) return null;
    return { ...q, stale: q.priceDate !== null && q.priceDate < staleBefore };
  };
  const shareCount = (valueBase: number, q: PlanQuote) =>
    Math.round((fromBase(valueBase, q.currency) / q.price!) * 1000) / 1000;

  const planRows = final.map((f): PlanRow => {
    const trade = trades[f.key];
    const fund = fundOf(f.buySecurityId);
    const cur = current.get(f.key)!;
    let shares: number | null = null;
    let sellAcross: string[] = [];
    if (trade > 0) {
      if (fund?.price) shares = shareCount(trade, fund);
    } else if (trade < 0) {
      const byFund = new Map<string, { label: string; value: number }>();
      for (const h of heldBy.get(f.key)!) {
        const entry = byFund.get(h.securityId) ?? { label: h.label, value: 0 };
        entry.value += h.valueBase;
        byFund.set(h.securityId, entry);
      }
      sellAcross = [...byFund.values()].sort((a, b) => b.value - a.value).map((e) => e.label);
      if (byFund.size === 1) {
        const q = quotes[[...byFund.keys()][0]];
        if (q?.price) shares = shareCount(-trade, q);
      }
    }
    return {
      key: f.key,
      name: f.name,
      className: f.className,
      fund,
      current: cur,
      currentPct: fraction(cur, countedTotal),
      targetPct: f.target,
      trade,
      afterPct: fraction(cur + trade, countedTotal + amount),
      shares,
      sellAcross,
    };
  });

  const dates = planRows.flatMap((r) => (r.fund?.priceDate ? [r.fund.priceDate] : []));
  return {
    ready: true,
    baseCurrency,
    amount,
    sells,
    countedTotal,
    accountsCounted: inputs.accounts.filter((a) => a.inTargets && !balanceOnly.has(a.id)).length,
    rows: planRows,
    // Nothing worth $0 is worth listing.
    leftOut: leftOut.filter((l) => l.value !== 0),
    rates: [
      ...new Set([
        ...holdings.map((h) => h.currency),
        ...planRows.flatMap((r) => (r.fund ? [r.fund.currency] : [])),
      ]),
    ]
      .filter((currency) => currency !== baseCurrency)
      .sort()
      .map((currency) => ({ currency, rate: rateOf(currency) })),
    totals,
    pricesAsOf: dates.length ? dates.sort()[0] : null,
  };
}

/** The plan's inputs from the targets view and securities list, with the unsaved drafts applied. */
export function planInputs(
  view: TargetSettingsView,
  securities: SecurityListItem[],
  drafts: { assignments: Record<string, string | null>; inTargets: Record<string, boolean> },
  today: string
): PlanInputs {
  const assignments: Record<string, string | null> = {};
  for (const f of view.funds) {
    assignments[f.securityId] = f.classId ? targetKey(f.classId, f.regionId) : null;
  }
  return {
    baseCurrency: view.baseCurrency,
    rates: view.rates,
    accounts: view.accounts.map((a) => ({
      id: a.id,
      name: a.name,
      inTargets: drafts.inTargets[a.id] ?? a.inTargets,
    })),
    holdings: view.holdings,
    assignments: { ...assignments, ...drafts.assignments },
    quotes: Object.fromEntries(
      securities.map((s) => [
        s.id,
        {
          securityId: s.id,
          ticker: s.label,
          name: s.name,
          currency: s.currency,
          price: s.latest?.price ?? null,
          priceDate: s.latest?.date ?? null,
        },
      ])
    ),
    today,
  };
}
