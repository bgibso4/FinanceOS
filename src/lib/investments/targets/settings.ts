import type { PrismaClient } from '@prisma/client';
import { systemClock, type Clock } from '@/lib/clock';
import { InvestmentInputError } from '../account-guard';
import type { CurrentHoldingsReader } from '../current-holdings';
import { utcDay } from '../dates';
import type { HoldingRow } from '../holdings-view';
import { roundCents } from '../money';
import {
  finalTargets,
  targetTotals,
  tiltProblem,
  type ClassInput,
  type FinalTarget,
  type RegionInput,
  type TargetSetup,
} from './allocation';
import type { PlanHolding } from './plan';
import { loadCurrentHoldings } from './load-holdings';
import { DEFAULT_CLASSES, DEFAULT_COUNTRIES, DEFAULT_REGIONS } from './defaults';

export type TargetCountryView = {
  id: string;
  name: string;
  weightPct: number;
  regionId: string;
};

export type TargetSettingsView = {
  /** Currency of every amount in the view (`UserSettings.baseCurrency`). */
  baseCurrency: string;
  classes: ClassInput[];
  regions: RegionInput[];
  countries: TargetCountryView[];
  final: FinalTarget[];
  totals: ReturnType<typeof targetTotals>;
  funds: {
    securityId: string;
    label: string;
    name: string;
    /** Ids of the accounts holding it. */
    heldIn: string[];
    valueBase: number;
    classId: string | null;
    regionId: string | null;
  }[];
  accounts: {
    id: string;
    name: string;
    institution: string | null;
    /** A balance with no holdings behind it: shown, but nothing to count toward a target. */
    balanceOnly: boolean;
    inTargets: boolean;
    valueBase: number;
  }[];
  /** Every current holding in every account, for the browser's plan. */
  holdings: PlanHolding[];
  /** One unit of each currency in base, for every currency of the holdings, accounts and securities. */
  rates: Record<string, number>;
};

export type TargetChange =
  | {
      section: 'classes';
      items: {
        id?: string;
        name: string;
        pct: number;
        splitByRegion: boolean;
        buySecurityId: string | null;
      }[];
    }
  | {
      section: 'regions';
      items: { id?: string; name: string; tiltPct: number; buySecurityId: string | null }[];
    }
  | {
      section: 'countries';
      items: { id?: string; name: string; weightPct: number; regionId: string }[];
    }
  | {
      section: 'funds';
      items: { securityId: string; classId: string | null; regionId: string | null }[];
    }
  | { section: 'accounts'; items: { accountId: string; inTargets: boolean }[] };

/** The two delegates `saveList` works on; both have the same row shape for what it touches. */
type ListModel = {
  findMany(args: { select: { id: true } }): Promise<{ id: string }[]>;
  update(args: { where: { id: string }; data: never }): Promise<unknown>;
  create(args: { data: never }): Promise<unknown>;
  deleteMany(args: { where: { id: { in: string[] } } }): Promise<unknown>;
};

function rejectDuplicates(ids: string[]) {
  if (new Set(ids).size !== ids.length) throw new InvestmentInputError('Duplicate id');
}

/** Investing targets: the setup, what is held, and validated saves one section at a time. */
export class TargetSettingsService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly holdings: Pick<CurrentHoldingsReader, 'read'>,
    private readonly clock: Clock = systemClock
  ) {}

  /** Create the starting setup when there are no classes. */
  async ensureDefaults(): Promise<void> {
    if ((await this.prisma.targetClass.count()) > 0) return;
    await this.prisma.$transaction(async (tx) => {
      if ((await tx.targetClass.count()) > 0) return;
      await tx.targetClass.createMany({
        data: DEFAULT_CLASSES.map((c, sortOrder) => ({ ...c, sortOrder })),
      });
      const regionIds = new Map<string, string>();
      for (const [sortOrder, r] of DEFAULT_REGIONS.entries()) {
        const row = await tx.targetRegion.create({ data: { ...r, sortOrder } });
        regionIds.set(r.name, row.id);
      }
      await tx.targetCountry.createMany({
        data: DEFAULT_COUNTRIES.map(({ region, ...c }, sortOrder) => ({
          ...c,
          sortOrder,
          regionId: regionIds.get(region)!,
        })),
      });
    });
  }

  async setup(): Promise<TargetSetup & { countries: TargetCountryView[] }> {
    await this.ensureDefaults();
    const [classes, regions, countries] = await Promise.all([
      this.prisma.targetClass.findMany({ orderBy: { sortOrder: 'asc' } }),
      this.prisma.targetRegion.findMany({ orderBy: { sortOrder: 'asc' } }),
      this.prisma.targetCountry.findMany({ orderBy: { sortOrder: 'asc' } }),
    ]);
    return {
      classes: classes.map(({ id, name, pct, splitByRegion, buySecurityId }) => ({
        id,
        name,
        pct,
        splitByRegion,
        buySecurityId,
      })),
      regions: regions.map(({ id, name, tiltPct, buySecurityId }) => ({
        id,
        name,
        tiltPct,
        buySecurityId,
      })),
      countries: countries.map(({ id, name, weightPct, regionId }) => ({
        id,
        name,
        weightPct,
        regionId,
      })),
    };
  }

  async read(): Promise<TargetSettingsView> {
    const setup = await this.setup();
    const today = utcDay(this.clock.now());
    const [{ accounts, baseCurrency, rates, rows }, securities, currencies] = await Promise.all([
      loadCurrentHoldings(this.prisma, this.holdings, today),
      this.prisma.security.findMany({
        where: { OR: [{ targetClassId: { not: null } }, { targetRegionId: { not: null } }] },
        select: { id: true, targetClassId: true, targetRegionId: true },
      }),
      this.prisma.security.findMany({ select: { currency: true }, distinct: ['currency'] }),
    ]);
    const assigned = new Map(securities.map((s) => [s.id, s]));
    const balanceOnly = new Set(rows.filter((r) => r.kind === 'account').map((r) => r.accountId));

    const byFund = new Map<string, HoldingRow[]>();
    for (const r of rows.filter((h) => h.kind === 'security')) {
      byFund.set(r.securityId, [...(byFund.get(r.securityId) ?? []), r]);
    }
    const funds = [...byFund.entries()]
      .map(([securityId, lines]) => ({
        securityId,
        label: lines[0].label,
        name: lines[0].name,
        // In account order, so the list reads the same on every load.
        heldIn: accounts.filter((a) => lines.some((l) => l.accountId === a.id)).map((a) => a.id),
        valueBase: roundCents(lines.reduce((s, l) => s + l.valueBase, 0)),
        classId: assigned.get(securityId)?.targetClassId ?? null,
        regionId: assigned.get(securityId)?.targetRegionId ?? null,
      }))
      .sort((a, b) => b.valueBase - a.valueBase);

    return {
      baseCurrency,
      classes: setup.classes,
      regions: setup.regions,
      countries: setup.countries,
      final: finalTargets(setup),
      totals: targetTotals(setup),
      funds,
      holdings: rows.map(({ accountId, securityId, kind, label, currency, valueBase }) => ({
        accountId,
        securityId,
        kind,
        label,
        currency,
        valueBase,
      })),
      rates: Object.fromEntries(
        [
          ...new Set([
            baseCurrency,
            ...rows.map((r) => r.currency),
            ...accounts.map((a) => a.currency),
            ...currencies.map((c) => c.currency),
          ]),
        ].map((c) => [c, c === baseCurrency ? 1 : rates.rate(c, baseCurrency)])
      ),
      accounts: accounts.map((a) => ({
        id: a.id,
        name: a.name,
        institution: a.institution,
        balanceOnly: balanceOnly.has(a.id),
        inTargets: a.inTargets,
        valueBase: roundCents(
          rows.filter((h) => h.accountId === a.id).reduce((s, h) => s + h.valueBase, 0)
        ),
      })),
    };
  }

  async save(change: TargetChange): Promise<TargetSettingsView> {
    await this.ensureDefaults();
    switch (change.section) {
      case 'classes':
        if (!change.items.length) throw new InvestmentInputError('Keep at least one class');
        await this.requireSecurities(change.items.map((c) => c.buySecurityId));
        if (change.items.filter((c) => c.splitByRegion).length > 1) {
          throw new InvestmentInputError('Only one class can be split by region');
        }
        await this.prisma.$transaction(async (tx) => {
          // A class changing its split leaves its funds with a wrong region: fix them first.
          const before = new Map(
            (await tx.targetClass.findMany({ select: { id: true, splitByRegion: true } })).map(
              (c) => [c.id, c.splitByRegion]
            )
          );
          const flipped = (on: boolean) =>
            change.items.flatMap((c) =>
              c.id && before.get(c.id) === !on && c.splitByRegion === on ? [c.id] : []
            );
          await tx.security.updateMany({
            where: { targetClassId: { in: flipped(false) } },
            data: { targetRegionId: null },
          });
          await tx.security.updateMany({
            where: { targetClassId: { in: flipped(true) } },
            data: { targetClassId: null, targetRegionId: null },
          });
          await this.saveList(
            tx.targetClass as unknown as ListModel,
            change.items,
            'class',
            (removed) =>
              tx.security.updateMany({
                where: { targetClassId: { in: removed } },
                data: { targetClassId: null, targetRegionId: null },
              })
          );
        });
        break;
      case 'regions':
        await this.requireSecurities(change.items.map((r) => r.buySecurityId));
        await this.requireValidTilts({
          regions: change.items.map((r, i) => ({ ...r, id: r.id ?? `new-${i}` })),
        });
        await this.prisma.$transaction((tx) =>
          this.saveList(tx.targetRegion as unknown as ListModel, change.items, 'region')
        );
        break;
      case 'countries':
        await this.saveCountries(change.items);
        break;
      case 'funds':
        await this.saveFunds(change.items);
        break;
      case 'accounts': {
        const ids = change.items.map((i) => i.accountId);
        rejectDuplicates(ids);
        const known = await this.prisma.account.findMany({
          where: { id: { in: ids }, trackingMode: 'investment', isActive: true },
          select: { id: true },
        });
        if (known.length !== ids.length) throw new InvestmentInputError('Unknown account');
        await this.prisma.$transaction(
          change.items.map((i) =>
            this.prisma.account.update({
              where: { id: i.accountId },
              data: { inTargets: i.inTargets },
            })
          )
        );
        break;
      }
    }
    return this.read();
  }

  /**
   * Refuses tilts that cannot be applied: the incoming section (new regions get stand-in ids) over
   * the saved setup. A combined regions + countries edit checks each against the other's saved list.
   */
  private async requireValidTilts(incoming: Partial<Pick<TargetSetup, 'regions' | 'countries'>>) {
    const [classes, regions, countries] = await Promise.all([
      this.prisma.targetClass.findMany({ orderBy: { sortOrder: 'asc' } }),
      this.prisma.targetRegion.findMany({ orderBy: { sortOrder: 'asc' } }),
      this.prisma.targetCountry.findMany(),
    ]);
    const problem = tiltProblem({ classes, regions, countries, ...incoming });
    if (problem) throw new InvestmentInputError(problem);
  }

  private async saveCountries(items: Extract<TargetChange, { section: 'countries' }>['items']) {
    const regions = new Set((await this.prisma.targetRegion.findMany()).map((r) => r.id));
    if (items.some((c) => !regions.has(c.regionId))) {
      throw new InvestmentInputError('Unknown region');
    }
    await this.requireValidTilts({ countries: items });
    await this.prisma.$transaction((tx) =>
      this.saveList(tx.targetCountry as unknown as ListModel, items, 'country')
    );
  }

  private async saveFunds(items: Extract<TargetChange, { section: 'funds' }>['items']) {
    const [classes, regions] = await Promise.all([
      this.prisma.targetClass.findMany(),
      this.prisma.targetRegion.findMany({ select: { id: true } }),
    ]);
    const securityIds = items.map((i) => i.securityId);
    rejectDuplicates(securityIds);
    await this.requireSecurities(securityIds, 'Unknown security');
    const split = new Set(classes.filter((c) => c.splitByRegion).map((c) => c.id));
    for (const i of items) {
      if (i.classId && !classes.some((c) => c.id === i.classId)) {
        throw new InvestmentInputError('Unknown class');
      }
      if (i.regionId && !regions.some((r) => r.id === i.regionId)) {
        throw new InvestmentInputError('Unknown region');
      }
      const isSplit = i.classId !== null && split.has(i.classId);
      if (isSplit && !i.regionId) throw new InvestmentInputError('Pick a region for this fund');
      if (!isSplit && i.regionId) {
        throw new InvestmentInputError('Only funds in a class split by region have a region');
      }
    }
    await this.prisma.$transaction(
      items.map((i) =>
        this.prisma.security.update({
          where: { id: i.securityId },
          data: { targetClassId: i.classId, targetRegionId: i.regionId },
        })
      )
    );
  }

  /** Every non-null id is a real security, else 400 with `message`. */
  private async requireSecurities(ids: (string | null)[], message = 'Unknown security') {
    const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
    if (!wanted.length) return;
    const found = await this.prisma.security.count({ where: { id: { in: wanted } } });
    if (found !== wanted.length) throw new InvestmentInputError(message);
  }

  /**
   * Make `model` hold exactly `items`, inside the caller's transaction: rows with an id are
   * updated, rows without one created, rows not listed deleted. `sortOrder` is the list index.
   * `beforeDelete` gets the ids about to be deleted, for cleanup that needs them still present.
   */
  private async saveList<T extends { id?: string }>(
    model: ListModel,
    items: T[],
    label: string,
    beforeDelete?: (removed: string[]) => Promise<unknown>
  ): Promise<void> {
    const existing = (await model.findMany({ select: { id: true } })).map((r) => r.id);
    const kept = new Set(items.map((i) => i.id).filter((id): id is string => !!id));
    rejectDuplicates([...items.map((i) => i.id)].filter((id): id is string => !!id));
    if ([...kept].some((id) => !existing.includes(id))) {
      throw new InvestmentInputError(`Unknown ${label}`);
    }
    const removed = existing.filter((id) => !kept.has(id));
    for (const [sortOrder, { id, ...data }] of items.entries()) {
      if (id) await model.update({ where: { id }, data: { ...data, sortOrder } as never });
      else await model.create({ data: { ...data, sortOrder } as never });
    }
    if (!removed.length) return;
    await beforeDelete?.(removed);
    await model.deleteMany({ where: { id: { in: removed } } });
  }
}
