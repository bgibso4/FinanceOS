// Pure, client-safe target math: no Prisma, no server imports.
import { roundCents } from '../money';

export type ClassInput = {
  id: string;
  name: string;
  pct: number;
  splitByRegion: boolean;
  buySecurityId: string | null;
};
export type RegionInput = {
  id: string;
  name: string;
  tiltPct: number;
  buySecurityId: string | null;
};
export type CountryInput = { weightPct: number; regionId: string };
export type TargetSetup = {
  classes: ClassInput[];
  regions: RegionInput[];
  countries: CountryInput[];
};

export type FinalTarget = {
  key: string;
  classId: string;
  regionId: string | null;
  name: string;
  className: string | null;
  buySecurityId: string | null;
  marketWeightPct: number | null;
  shareOfClass: number | null;
  target: number;
};

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export const targetKey = (classId: string, regionId: string | null) =>
  regionId === null ? classId : `${classId}:${regionId}`;

export function targetTotals(setup: TargetSetup): { countryWeightPct: number; classPct: number } {
  return {
    countryWeightPct: sum(setup.countries.map((c) => c.weightPct)),
    classPct: sum(setup.classes.map((c) => c.pct)),
  };
}

const regionWeight = (setup: TargetSetup, regionId: string) =>
  sum(setup.countries.filter((c) => c.regionId === regionId).map((c) => c.weightPct));

/**
 * Each region's share of the split class. A tilted region takes its market share plus its tilt in
 * points; untilted regions with market weight share what is left in proportion to market weight.
 * Every share is 0 until some country has weight.
 */
function regionShares(setup: TargetSetup): Map<string, number> {
  const weights = setup.regions.map((r) => regionWeight(setup, r.id));
  const total = sum(weights);
  const shares = new Map<string, number>();
  if (total <= 0) {
    setup.regions.forEach((r) => shares.set(r.id, 0));
    return shares;
  }
  const tiltedShare = (r: RegionInput, i: number) => weights[i] / total + r.tiltPct / 100;
  const tiltedSum = sum(
    setup.regions.flatMap((r, i) => (r.tiltPct !== 0 ? [tiltedShare(r, i)] : []))
  );
  const freeBase = sum(
    setup.regions.flatMap((r, i) => (r.tiltPct === 0 ? [weights[i] / total] : []))
  );
  setup.regions.forEach((r, i) => {
    if (r.tiltPct !== 0) shares.set(r.id, tiltedShare(r, i));
    else shares.set(r.id, freeBase > 0 ? (weights[i] / total) * ((1 - tiltedSum) / freeBase) : 0);
  });
  return shares;
}

/** Why the tilts cannot be applied, or null. Nothing to check until some country has weight. */
export function tiltProblem(setup: TargetSetup): string | null {
  if (!setup.regions.some((r) => regionWeight(setup, r.id) > 0)) return null;
  const className = setup.classes.find((c) => c.splitByRegion)?.name ?? 'Stocks';
  const shares = regionShares(setup);
  for (const r of setup.regions) {
    const share = shares.get(r.id) ?? 0;
    if (share < -1e-9) return `Tilts leave ${r.name} below 0% of ${className}`;
    if (share > 1 + 1e-9) return `Tilts push ${r.name} above 100% of ${className}`;
  }
  const tilts = sum(setup.regions.map((r) => r.tiltPct));
  const hasFree = setup.regions.some((r) => r.tiltPct === 0 && regionWeight(setup, r.id) > 0);
  if (!hasFree && Math.abs(tilts) > 1e-9) {
    const signed = `${tilts > 0 ? '+' : ''}${tilts.toFixed(1)}`;
    return `With no untilted region to make room, tilts must add up to 0 (they add up to ${signed})`;
  }
  return null;
}

/** Flat list of final targets (fractions of the portfolio), classes in order, regions inside their class. */
export function finalTargets(setup: TargetSetup): FinalTarget[] {
  const { classPct } = targetTotals(setup);
  const shares = regionShares(setup);

  return setup.classes.flatMap((cls): FinalTarget[] => {
    const classFraction = classPct > 0 ? cls.pct / classPct : 0;
    if (!cls.splitByRegion) {
      return [
        {
          key: targetKey(cls.id, null),
          classId: cls.id,
          regionId: null,
          name: cls.name,
          className: null,
          buySecurityId: cls.buySecurityId,
          marketWeightPct: null,
          shareOfClass: null,
          target: classFraction,
        },
      ];
    }
    return setup.regions.map((r) => {
      const share = shares.get(r.id) ?? 0;
      return {
        key: targetKey(cls.id, r.id),
        classId: cls.id,
        regionId: r.id,
        name: r.name,
        className: cls.name,
        buySecurityId: r.buySecurityId,
        marketWeightPct: regionWeight(setup, r.id),
        shareOfClass: share,
        target: classFraction * share,
      };
    });
  });
}

/**
 * Dollar trade per row key (positive buys, negative sells).
 * gap = target * (total + amount) - current. Sells off: fill positive gaps, split any extra by
 * target, or split the amount by gap if it is smaller. Rounded to cents; the remainder goes on the
 * largest trade (the largest buy when sells are off) so the trades add up to the amount.
 */
export function planTrades(
  rows: { key: string; current: number; target: number }[],
  amount: number,
  sells: boolean
): Record<string, number> {
  if (Math.abs(sum(rows.map((r) => r.target)) - 1) > 1e-6) {
    throw new RangeError('Targets must add up to 1');
  }
  const after = sum(rows.map((r) => r.current)) + amount;
  const gaps = rows.map((r) => r.target * after - r.current);

  let raw: number[];
  if (sells) {
    raw = gaps;
  } else {
    const buys = gaps.map((g) => Math.max(g, 0));
    const filled = sum(buys);
    raw =
      amount >= filled
        ? buys.map((b, i) => b + (amount - filled) * rows[i].target)
        : buys.map((b) => (b * amount) / filled);
  }

  const cents = raw.map(roundCents);
  if (cents.length > 0) {
    // Sells off: the remainder goes to the largest buy (never to a target that is over).
    const pick = (value: (i: number) => number) =>
      cents.reduce((best, _, i) => (value(i) > value(best) ? i : best), 0);
    const target = sells ? pick((i) => Math.abs(cents[i])) : pick((i) => raw[i]);
    cents[target] = roundCents(cents[target] + amount - sum(cents));
  }
  return Object.fromEntries(rows.map((r, i) => [r.key, cents[i]]));
}
