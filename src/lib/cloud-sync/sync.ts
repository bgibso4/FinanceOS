/**
 * Cloud Sync - Database Export/Import
 *
 * Handles exporting the database to a sync payload and importing from one.
 * Excludes Plaid/Teller tables (device-local only).
 */

import { prisma as defaultPrisma } from '@/lib/prisma';
import { utcDay } from '@/lib/investments/dates';
import type { PrismaClient } from '@prisma/client';
import type {
  SyncPayload,
  SyncData,
  SyncMetadata,
  AccountExport,
  TransactionExport,
  TripExport,
  TripDismissalExport,
  SplitwiseImportExport,
  SplitwiseRowExport,
  CategoryExport,
  RuleExport,
  CategoryBudgetExport,
  MonthlySnapshotExport,
  NetWorthSnapshotExport,
  ExchangeRateExport,
  TagExport,
  GoalExport,
  UserSettingsExport,
  RecurringTransactionExport,
} from './types';
import { upgradeLegacyCodes, validateSyncPayload } from './types';

// Allow tests to inject a different Prisma client
let prismaInstance: PrismaClient = defaultPrisma;

export function setPrismaClient(client: PrismaClient): void {
  prismaInstance = client;
}

export function resetPrismaClient(): void {
  prismaInstance = defaultPrisma;
}

function getPrisma(): PrismaClient {
  return prismaInstance;
}

/**
 * Get or create a unique device ID for this device
 */
export function getDeviceId(): string {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    // Server-side or test environment: generate a new one each time
    return crypto.randomUUID();
  }

  try {
    const storageKey = 'financeos-device-id';
    let deviceId = localStorage.getItem(storageKey);

    if (!deviceId) {
      deviceId = crypto.randomUUID();
      localStorage.setItem(storageKey, deviceId);
    }

    return deviceId;
  } catch {
    // localStorage not available (e.g., in tests)
    return crypto.randomUUID();
  }
}

/**
 * Generate SHA-256 checksum of data for integrity verification
 */
export async function generateChecksum(data: SyncData): Promise<string> {
  const encoder = new TextEncoder();
  const jsonString = JSON.stringify(data);
  const hashBuffer = await crypto.subtle.digest('SHA-256', encoder.encode(jsonString));
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Export the entire database to a sync payload
 */
export async function exportDatabase(): Promise<SyncPayload> {
  // Fetch all data in parallel
  const [
    accounts,
    transactions,
    categories,
    rules,
    budgets,
    monthlySnapshots,
    netWorthSnapshots,
    exchangeRates,
    tags,
    goals,
    recurringTransactions,
    settings,
    accountBalances,
    securities,
    securityPrices,
    securityEvents,
    targetClasses,
    targetRegions,
    targetCountries,
    holdingSnapshots,
    investmentTransactions,
    trips,
    tripDismissals,
    splitwiseImports,
    splitwiseRows,
  ] = await Promise.all([
    getPrisma().account.findMany(),
    getPrisma().transaction.findMany(),
    getPrisma().category.findMany(),
    getPrisma().rule.findMany(),
    getPrisma().categoryBudget.findMany(),
    getPrisma().monthlySnapshot.findMany(),
    getPrisma().netWorthSnapshot.findMany(),
    getPrisma().exchangeRate.findMany(),
    getPrisma().tag.findMany(),
    getPrisma().goal.findMany(),
    getPrisma().recurringTransaction.findMany(),
    getPrisma().userSettings.findFirst(),
    getPrisma().accountBalance.findMany(),
    getPrisma().security.findMany(),
    getPrisma().securityPrice.findMany(),
    getPrisma().securityEvent.findMany(),
    getPrisma().targetClass.findMany(),
    getPrisma().targetRegion.findMany(),
    getPrisma().targetCountry.findMany(),
    getPrisma().holdingSnapshot.findMany(),
    getPrisma().investmentTransaction.findMany(),
    getPrisma().trip.findMany(),
    getPrisma().tripDismissal.findMany(),
    getPrisma().splitwiseImport.findMany(),
    getPrisma().splitwiseRow.findMany(),
  ]);

  // Transform to export format (convert dates to ISO strings)
  const data: SyncData = {
    accounts: accounts.map(
      (a): AccountExport => ({
        id: a.id,
        name: a.name,
        type: a.type,
        institution: a.institution,
        currency: a.currency,
        isActive: a.isActive,
        notes: a.notes,
        trackingMode: a.trackingMode,
        balanceSource: a.balanceSource,
        invertAmounts: a.invertAmounts,
        sortOrder: a.sortOrder,
        inTargets: a.inTargets,
        createdAt: a.createdAt.toISOString(),
      })
    ),
    transactions: transactions.map(
      (t): TransactionExport => ({
        id: t.id,
        date: t.date.toISOString(),
        amount: t.amount,
        accountId: t.accountId,
        merchant: t.merchant,
        merchantNormalized: t.merchantNormalized,
        categoryId: t.categoryId,
        tags: t.tags,
        note: t.note,
        isTransfer: t.isTransfer,
        isOutsideBudget: t.isOutsideBudget,
        isPending: t.isPending,
        transferGroupId: t.transferGroupId,
        confidenceScore: t.confidenceScore,
        externalId: t.externalId,
        importHash: t.importHash,
        isOffset: t.isOffset,
        linkedTransactionId: t.linkedTransactionId,
        isSplitParent: t.isSplitParent,
        parentTransactionId: t.parentTransactionId,
        tripId: t.tripId,
        createdAt: t.createdAt.toISOString(),
      })
    ),
    categories: categories.map(
      (c): CategoryExport => ({
        id: c.id,
        name: c.name,
        parentId: c.parentId,
        type: c.type,
        createdAt: c.createdAt.toISOString(),
      })
    ),
    rules: rules.map(
      (r): RuleExport => ({
        id: r.id,
        conditions: r.conditions,
        categoryId: r.categoryId,
        renameTo: r.renameTo,
        description: r.description,
        priority: r.priority,
        isEnabled: r.isEnabled,
        createdAt: r.createdAt.toISOString(),
      })
    ),
    budgets: budgets.map(
      (b): CategoryBudgetExport => ({
        id: b.id,
        month: b.month,
        categoryId: b.categoryId,
        limitAmount: b.limitAmount,
        createdAt: b.createdAt.toISOString(),
      })
    ),
    monthlySnapshots: monthlySnapshots.map(
      (s): MonthlySnapshotExport => ({
        id: s.id,
        month: s.month,
        incomeTotal: s.incomeTotal,
        spendingTotal: s.spendingTotal,
        savingsTotal: s.savingsTotal,
        savingsRatePct: s.savingsRatePct,
        categoryTotals: s.categoryTotals,
        merchantTotals: s.merchantTotals,
        createdAt: s.createdAt.toISOString(),
      })
    ),
    netWorthSnapshots: netWorthSnapshots.map(
      (s): NetWorthSnapshotExport => ({
        id: s.id,
        date: s.date.toISOString(),
        netWorth: s.netWorth,
        totalAssets: s.totalAssets,
        totalLiabilities: s.totalLiabilities,
        accountBalances: s.accountBalances,
        period: s.period,
        notes: s.notes,
        isAutomatic: s.isAutomatic,
        createdAt: s.createdAt.toISOString(),
      })
    ),
    exchangeRates: exchangeRates.map(
      (e): ExchangeRateExport => ({
        id: e.id,
        fromCurrency: e.fromCurrency,
        toCurrency: e.toCurrency,
        date: e.date.toISOString(),
        rate: e.rate,
        updatedAt: e.updatedAt.toISOString(),
        createdAt: e.createdAt.toISOString(),
      })
    ),
    tags: tags.map(
      (t): TagExport => ({
        id: t.id,
        name: t.name,
        color: t.color,
        createdAt: t.createdAt.toISOString(),
      })
    ),
    goals: goals.map(
      (g): GoalExport => ({
        id: g.id,
        name: g.name,
        type: g.type,
        targetAmount: g.targetAmount,
        trackingMethod: g.trackingMethod,
        categoryId: g.categoryId,
        tagId: g.tagId,
        accountId: g.accountId,
        startDate: g.startDate,
        endDate: g.endDate,
        status: g.status,
        createdAt: g.createdAt.toISOString(),
        updatedAt: g.updatedAt.toISOString(),
      })
    ),
    recurringTransactions: recurringTransactions.map(
      (r): RecurringTransactionExport => ({
        id: r.id,
        merchantPattern: r.merchantPattern,
        merchantDisplay: r.merchantDisplay,
        accountId: r.accountId,
        categoryId: r.categoryId,
        frequency: r.frequency,
        expectedAmount: r.expectedAmount,
        amountVariance: r.amountVariance,
        expectedDayOfMonth: r.expectedDayOfMonth,
        medianIntervalDays: r.medianIntervalDays,
        confidence: r.confidence,
        intervalRegularity: r.intervalRegularity,
        amountConsistency: r.amountConsistency,
        transactionCount: r.transactionCount,
        firstSeenDate: r.firstSeenDate.toISOString(),
        lastSeenDate: r.lastSeenDate.toISOString(),
        status: r.status,
        nextExpectedDate: r.nextExpectedDate ? r.nextExpectedDate.toISOString() : null,
        isManualOverride: r.isManualOverride,
        manuallyCreated: r.manuallyCreated,
        priceHistory: r.priceHistory,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })
    ),
    settings: settings
      ? ({
          id: settings.id,
          baseCurrency: settings.baseCurrency,
          inflationRegion: settings.inflationRegion,
          savingsTargetPct: settings.savingsTargetPct,
          updatedAt: settings.updatedAt.toISOString(),
          createdAt: settings.createdAt.toISOString(),
        } as UserSettingsExport)
      : null,
    accountBalances: accountBalances.map((r) => ({
      id: r.id,
      accountId: r.accountId,
      date: r.date.toISOString(),
      balance: r.balance,
      currency: r.currency,
      source: r.source,
      createdAt: r.createdAt.toISOString(),
    })),
    securities: securities.map((r) => ({
      id: r.id,
      plaidSecurityId: r.plaidSecurityId,
      ticker: r.ticker,
      name: r.name,
      type: r.type,
      currency: r.currency,
      exchangeMic: r.exchangeMic,
      priceSymbol: r.priceSymbol,
      priceSymbolOverride: r.priceSymbolOverride,
      pricing: r.pricing,
      fixedPrice: r.fixedPrice,
      pricesFetchedFrom: r.pricesFetchedFrom?.toISOString() ?? null,
      proxySecurityId: r.proxySecurityId,
      targetClassId: r.targetClassId,
      targetRegionId: r.targetRegionId,
      userAdded: r.userAdded,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    })),
    securityPrices: securityPrices.map((r) => ({
      id: r.id,
      securityId: r.securityId,
      date: r.date.toISOString(),
      close: r.close,
      source: r.source,
      createdAt: r.createdAt.toISOString(),
    })),
    securityEvents: securityEvents.map((r) => ({
      id: r.id,
      securityId: r.securityId,
      date: r.date.toISOString(),
      type: r.type,
      amount: r.amount,
      ratio: r.ratio,
      source: r.source,
      createdAt: r.createdAt.toISOString(),
    })),
    targetClasses,
    targetRegions,
    targetCountries,
    holdingSnapshots: holdingSnapshots.map((r) => ({
      id: r.id,
      accountId: r.accountId,
      securityId: r.securityId,
      date: r.date.toISOString(),
      quantity: r.quantity,
      price: r.price,
      value: r.value,
      costBasis: r.costBasis,
      source: r.source,
      createdAt: r.createdAt.toISOString(),
    })),
    investmentTransactions: investmentTransactions.map((r) => ({
      id: r.id,
      accountId: r.accountId,
      securityId: r.securityId,
      externalId: r.externalId,
      date: r.date.toISOString(),
      type: r.type,
      subtype: r.subtype,
      name: r.name,
      quantity: r.quantity,
      price: r.price,
      amount: r.amount,
      fees: r.fees,
      currency: r.currency,
      source: r.source,
      isCancelled: r.isCancelled,
      linkedTransactionId: r.linkedTransactionId,
      createdAt: r.createdAt.toISOString(),
    })),
    trips: trips.map(
      (t): TripExport => ({
        id: t.id,
        name: t.name,
        startDate: t.startDate,
        endDate: t.endDate,
        createdAt: t.createdAt.toISOString(),
      })
    ),
    tripDismissals: tripDismissals.map(
      (d): TripDismissalExport => ({
        tripId: d.tripId,
        transactionId: d.transactionId,
        createdAt: d.createdAt.toISOString(),
      })
    ),
    splitwiseImports: splitwiseImports.map(
      (i): SplitwiseImportExport => ({
        id: i.id,
        accountId: i.accountId,
        group: i.group,
        fileName: i.fileName,
        person: i.person,
        result: i.result,
        undo: i.undo,
        createdAt: i.createdAt.toISOString(),
      })
    ),
    splitwiseRows: splitwiseRows.map(
      (r): SplitwiseRowExport => ({
        id: r.id,
        accountId: r.accountId,
        group: r.group,
        date: r.date,
        description: r.description,
        cost: r.cost,
        amount: r.amount,
        status: r.status,
        transactionId: r.transactionId,
        createdAt: r.createdAt.toISOString(),
      })
    ),
  };

  const checksum = await generateChecksum(data);

  const metadata: SyncMetadata = {
    recordCounts: {
      accounts: data.accounts.length,
      transactions: data.transactions.length,
      categories: data.categories.length,
      rules: data.rules.length,
      budgets: data.budgets.length,
      monthlySnapshots: data.monthlySnapshots.length,
      netWorthSnapshots: data.netWorthSnapshots.length,
      exchangeRates: data.exchangeRates.length,
      tags: (data.tags || []).length,
      goals: (data.goals || []).length,
      recurringTransactions: (data.recurringTransactions || []).length,
      accountBalances: data.accountBalances?.length ?? 0,
      securities: data.securities?.length ?? 0,
      securityPrices: data.securityPrices?.length ?? 0,
      securityEvents: data.securityEvents?.length ?? 0,
      holdingSnapshots: data.holdingSnapshots?.length ?? 0,
      investmentTransactions: data.investmentTransactions?.length ?? 0,
      trips: data.trips?.length ?? 0,
      tripDismissals: data.tripDismissals?.length ?? 0,
      splitwiseImports: data.splitwiseImports?.length ?? 0,
      splitwiseRows: data.splitwiseRows?.length ?? 0,
    },
    checksum,
  };

  const payload: SyncPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    deviceId: getDeviceId(),
    data,
    metadata,
  };

  return payload;
}

async function hasLocalSplitwiseData(): Promise<boolean> {
  const db = getPrisma();
  const found = await Promise.all([
    db.splitwiseRow.findFirst({ select: { id: true } }),
    db.splitwiseImport.findFirst({ select: { id: true } }),
  ]);
  return found.some(Boolean);
}

async function hasLocalInvestmentData(): Promise<boolean> {
  const db = getPrisma();
  const found = await Promise.all([
    db.accountBalance.findFirst({ select: { id: true } }),
    db.investmentTransaction.findFirst({ select: { id: true } }),
    db.holdingSnapshot.findFirst({ select: { id: true } }),
    db.account.findFirst({ where: { trackingMode: 'investment' }, select: { id: true } }),
  ]);
  return found.some(Boolean);
}

/**
 * Import a sync payload into the database
 * Replaces all existing data (except Plaid/Teller connections)
 */
export async function importDatabase(payload: SyncPayload): Promise<void> {
  // Validate the payload
  const validated = validateSyncPayload(payload);

  // Verify checksum over the payload as received: validation fills defaults for fields an
  // older device never wrote, which would otherwise change the bytes it checksummed.
  const checksum = await generateChecksum(payload.data);
  if (checksum !== validated.metadata.checksum) {
    throw new Error('Sync payload checksum mismatch - data may be corrupted');
  }

  const data = upgradeLegacyCodes(validated.data);

  // A payload from a build without investment support has no investment arrays. Importing it
  // would delete every local investment row and restore pre-migration accounts, so refuse it
  // when there is investment data to lose. The same goes for a payload from before trips or
  // before the Splitwise import.
  if (
    (data.accountBalances === undefined && (await hasLocalInvestmentData())) ||
    (data.trips === undefined && (await getPrisma().trip.findFirst({ select: { id: true } }))) ||
    (data.splitwiseRows === undefined && (await hasLocalSplitwiseData()))
  ) {
    throw new Error(
      'Cloud data is from an older FinanceOS version; update the other device and push again'
    );
  }

  // Use a transaction to ensure atomicity
  await getPrisma().$transaction(async (tx) => {
    // Delete existing data (order matters due to foreign keys)
    // Keep Plaid/Teller tables untouched!
    // Investment tables first: they reference accounts, securities and transactions
    await tx.investmentTransaction.deleteMany();
    await tx.holdingSnapshot.deleteMany();
    await tx.accountBalance.deleteMany();
    await tx.securityEvent.deleteMany();
    await tx.securityPrice.deleteMany();
    await tx.targetCountry.deleteMany();
    await tx.targetRegion.deleteMany();
    await tx.targetClass.deleteMany();
    await tx.security.deleteMany();
    await tx.recurringTransaction.deleteMany();
    await tx.tripDismissal.deleteMany();
    await tx.splitwiseRow.deleteMany();
    await tx.splitwiseImport.deleteMany();
    await tx.transaction.deleteMany();
    await tx.trip.deleteMany();
    await tx.goal.deleteMany();
    await tx.categoryBudget.deleteMany();
    await tx.rule.deleteMany();
    await tx.category.deleteMany();
    await tx.tag.deleteMany();
    await tx.monthlySnapshot.deleteMany();
    await tx.netWorthSnapshot.deleteMany();
    await tx.exchangeRate.deleteMany();
    await tx.userSettings.deleteMany();

    // Delete accounts but preserve Plaid/Teller connections
    // First, get accounts with connections
    const accountsWithConnections = await tx.account.findMany({
      where: {
        OR: [{ plaidConnection: { isNot: null } }, { tellerConnection: { isNot: null } }],
      },
      select: { id: true },
    });
    const connectedAccountIds = new Set(accountsWithConnections.map((a) => a.id));

    // Delete accounts without connections
    await tx.account.deleteMany({
      where: {
        id: { notIn: Array.from(connectedAccountIds) },
      },
    });

    // Import categories first (due to parent references)
    // Sort by parentId to ensure parents are created before children
    const sortedCategories = [...data.categories].sort((a, b) => {
      if (a.parentId === null && b.parentId !== null) return -1;
      if (a.parentId !== null && b.parentId === null) return 1;
      return 0;
    });

    for (const cat of sortedCategories) {
      await tx.category.upsert({
        where: { id: cat.id },
        create: {
          id: cat.id,
          name: cat.name,
          parentId: cat.parentId,
          type: cat.type,
          createdAt: new Date(cat.createdAt),
        },
        update: {
          name: cat.name,
          parentId: cat.parentId,
          type: cat.type,
        },
      });
    }

    // Import accounts (skip those with existing connections)
    for (const acc of data.accounts) {
      if (connectedAccountIds.has(acc.id)) {
        // Update existing connected account (but don't overwrite connection)
        await tx.account.update({
          where: { id: acc.id },
          data: {
            name: acc.name,
            type: acc.type,
            institution: acc.institution,
            currency: acc.currency,
            isActive: acc.isActive,
            notes: acc.notes,
            trackingMode: acc.trackingMode,
            balanceSource: acc.balanceSource ?? null,
            invertAmounts: acc.invertAmounts,
            sortOrder: acc.sortOrder,
            inTargets: acc.inTargets ?? true,
          },
        });
      } else {
        // Create new account
        await tx.account.create({
          data: {
            id: acc.id,
            name: acc.name,
            type: acc.type,
            institution: acc.institution,
            currency: acc.currency,
            isActive: acc.isActive,
            notes: acc.notes,
            trackingMode: acc.trackingMode,
            balanceSource: acc.balanceSource ?? null,
            invertAmounts: acc.invertAmounts,
            sortOrder: acc.sortOrder,
            inTargets: acc.inTargets ?? true,
            createdAt: new Date(acc.createdAt),
          },
        });
      }
    }

    // Import rules
    for (const rule of data.rules) {
      await tx.rule.create({
        data: {
          id: rule.id,
          conditions: rule.conditions,
          categoryId: rule.categoryId,
          renameTo: rule.renameTo,
          description: rule.description ?? null,
          priority: rule.priority,
          isEnabled: rule.isEnabled,
          createdAt: new Date(rule.createdAt),
        },
      });
    }

    // Import transactions — parents before parts (parentTransactionId is a self-FK)
    const sortedTransactions = [...data.transactions].sort((a, b) => {
      if (a.parentTransactionId && !b.parentTransactionId) return 1;
      if (!a.parentTransactionId && b.parentTransactionId) return -1;
      return 0;
    });

    // Trips before the transactions that point at them
    for (const trip of data.trips ?? []) {
      await tx.trip.create({
        data: {
          id: trip.id,
          name: trip.name,
          startDate: trip.startDate,
          endDate: trip.endDate,
          createdAt: new Date(trip.createdAt),
        },
      });
    }

    for (const txn of sortedTransactions) {
      await tx.transaction.create({
        data: {
          id: txn.id,
          date: new Date(txn.date),
          amount: txn.amount,
          accountId: txn.accountId,
          merchant: txn.merchant,
          merchantNormalized: txn.merchantNormalized,
          categoryId: txn.categoryId,
          tags: txn.tags,
          note: txn.note,
          isTransfer: txn.isTransfer,
          isOutsideBudget: txn.isOutsideBudget,
          isPending: txn.isPending,
          transferGroupId: txn.transferGroupId,
          confidenceScore: txn.confidenceScore,
          externalId: txn.externalId,
          importHash: txn.importHash,
          isOffset: txn.isOffset,
          linkedTransactionId: txn.linkedTransactionId,
          isSplitParent: txn.isSplitParent ?? false,
          parentTransactionId: txn.parentTransactionId ?? null,
          tripId: txn.tripId ?? null,
          createdAt: new Date(txn.createdAt),
        },
      });
    }

    for (const d of data.tripDismissals ?? []) {
      await tx.tripDismissal.create({
        data: {
          tripId: d.tripId,
          transactionId: d.transactionId,
          createdAt: new Date(d.createdAt),
        },
      });
    }

    // Splitwise rows after the transactions they link to
    for (const r of data.splitwiseImports ?? []) {
      await tx.splitwiseImport.create({ data: { ...r, createdAt: new Date(r.createdAt) } });
    }
    for (const r of data.splitwiseRows ?? []) {
      await tx.splitwiseRow.create({ data: { ...r, createdAt: new Date(r.createdAt) } });
    }

    // Import investment data (after accounts and transactions; securities before their dependents)
    for (const r of data.securities ?? []) {
      const {
        pricesFetchedFrom,
        proxySecurityId: _proxy,
        targetClassId: _class,
        targetRegionId: _region,
        userAdded,
        ...rest
      } = r;
      await tx.security.create({
        data: {
          ...rest,
          userAdded: userAdded ?? false,
          pricesFetchedFrom: pricesFetchedFrom ? new Date(pricesFetchedFrom) : null,
          createdAt: new Date(r.createdAt),
          updatedAt: new Date(r.updatedAt),
        },
      });
    }
    // A proxy is another security, so link proxies once every security exists.
    for (const r of data.securities ?? []) {
      if (!r.proxySecurityId) continue;
      await tx.security.update({
        where: { id: r.id },
        data: { proxySecurityId: r.proxySecurityId, updatedAt: new Date(r.updatedAt) },
      });
    }
    // Targets reference securities (buy-with) and securities reference targets, so create the
    // targets after the securities, then link each security's assignment.
    for (const r of data.targetClasses ?? []) await tx.targetClass.create({ data: r });
    for (const r of data.targetRegions ?? []) await tx.targetRegion.create({ data: r });
    for (const r of data.targetCountries ?? []) await tx.targetCountry.create({ data: r });
    for (const r of data.securities ?? []) {
      if (!r.targetClassId && !r.targetRegionId) continue;
      await tx.security.update({
        where: { id: r.id },
        data: {
          targetClassId: r.targetClassId ?? null,
          targetRegionId: r.targetRegionId ?? null,
          updatedAt: new Date(r.updatedAt),
        },
      });
    }
    for (const r of data.securityPrices ?? []) {
      await tx.securityPrice.create({
        data: { ...r, date: new Date(r.date), createdAt: new Date(r.createdAt) },
      });
    }
    for (const r of data.securityEvents ?? []) {
      await tx.securityEvent.create({
        data: { ...r, date: new Date(r.date), createdAt: new Date(r.createdAt) },
      });
    }
    for (const r of data.accountBalances ?? []) {
      await tx.accountBalance.create({
        data: { ...r, date: new Date(r.date), createdAt: new Date(r.createdAt) },
      });
    }
    for (const r of data.holdingSnapshots ?? []) {
      await tx.holdingSnapshot.create({
        data: { ...r, date: new Date(r.date), createdAt: new Date(r.createdAt) },
      });
    }
    for (const r of data.investmentTransactions ?? []) {
      await tx.investmentTransaction.create({
        data: { ...r, date: new Date(r.date), createdAt: new Date(r.createdAt) },
      });
    }

    // Import budgets
    for (const budget of data.budgets) {
      await tx.categoryBudget.create({
        data: {
          id: budget.id,
          month: budget.month,
          categoryId: budget.categoryId,
          limitAmount: budget.limitAmount,
          createdAt: new Date(budget.createdAt),
        },
      });
    }

    // Import monthly snapshots
    for (const snapshot of data.monthlySnapshots) {
      await tx.monthlySnapshot.create({
        data: {
          id: snapshot.id,
          month: snapshot.month,
          incomeTotal: snapshot.incomeTotal,
          spendingTotal: snapshot.spendingTotal,
          savingsTotal: snapshot.savingsTotal,
          savingsRatePct: snapshot.savingsRatePct,
          categoryTotals: snapshot.categoryTotals,
          merchantTotals: snapshot.merchantTotals,
          createdAt: new Date(snapshot.createdAt),
        },
      });
    }

    // Import net worth snapshots
    for (const snapshot of data.netWorthSnapshots) {
      await tx.netWorthSnapshot.create({
        data: {
          id: snapshot.id,
          date: new Date(snapshot.date),
          netWorth: snapshot.netWorth,
          totalAssets: snapshot.totalAssets,
          totalLiabilities: snapshot.totalLiabilities,
          accountBalances: snapshot.accountBalances,
          period: snapshot.period,
          notes: snapshot.notes,
          isAutomatic: snapshot.isAutomatic,
          createdAt: new Date(snapshot.createdAt),
        },
      });
    }

    // Import exchange rates
    for (const rate of data.exchangeRates) {
      await tx.exchangeRate.create({
        data: {
          id: rate.id,
          fromCurrency: rate.fromCurrency,
          toCurrency: rate.toCurrency,
          date: utcDay(rate.date ?? rate.updatedAt),
          rate: rate.rate,
          updatedAt: new Date(rate.updatedAt),
          createdAt: new Date(rate.createdAt),
        },
      });
    }

    // Import tags
    if (data.tags) {
      for (const tag of data.tags) {
        await tx.tag.create({
          data: {
            id: tag.id,
            name: tag.name,
            color: tag.color,
            createdAt: new Date(tag.createdAt),
          },
        });
      }
    }

    // Import goals
    if (data.goals) {
      for (const goal of data.goals) {
        await tx.goal.create({
          data: {
            id: goal.id,
            name: goal.name,
            type: goal.type,
            targetAmount: goal.targetAmount,
            trackingMethod: goal.trackingMethod,
            categoryId: goal.categoryId,
            tagId: goal.tagId,
            accountId: goal.accountId,
            startDate: goal.startDate,
            endDate: goal.endDate,
            status: goal.status,
            createdAt: new Date(goal.createdAt),
            updatedAt: new Date(goal.updatedAt),
          },
        });
      }
    }

    // Import recurring transactions
    if (data.recurringTransactions) {
      for (const rt of data.recurringTransactions) {
        await tx.recurringTransaction.create({
          data: {
            id: rt.id,
            merchantPattern: rt.merchantPattern,
            merchantDisplay: rt.merchantDisplay,
            accountId: rt.accountId,
            categoryId: rt.categoryId,
            frequency: rt.frequency,
            expectedAmount: rt.expectedAmount,
            amountVariance: rt.amountVariance,
            expectedDayOfMonth: rt.expectedDayOfMonth,
            medianIntervalDays: rt.medianIntervalDays,
            confidence: rt.confidence,
            intervalRegularity: rt.intervalRegularity,
            amountConsistency: rt.amountConsistency,
            transactionCount: rt.transactionCount,
            firstSeenDate: new Date(rt.firstSeenDate),
            lastSeenDate: new Date(rt.lastSeenDate),
            status: rt.status,
            nextExpectedDate: rt.nextExpectedDate ? new Date(rt.nextExpectedDate) : null,
            isManualOverride: rt.isManualOverride,
            manuallyCreated: rt.manuallyCreated,
            priceHistory: rt.priceHistory,
            createdAt: new Date(rt.createdAt),
            updatedAt: new Date(rt.updatedAt),
          },
        });
      }
    }

    // Import settings
    if (data.settings) {
      await tx.userSettings.create({
        data: {
          id: data.settings.id,
          baseCurrency: data.settings.baseCurrency,
          inflationRegion: data.settings.inflationRegion ?? 'US',
          savingsTargetPct: data.settings.savingsTargetPct ?? null,
          updatedAt: new Date(data.settings.updatedAt),
          createdAt: new Date(data.settings.createdAt),
        },
      });
    }
  });
}

/**
 * Get record counts for status display
 */
export async function getRecordCounts(): Promise<SyncMetadata['recordCounts']> {
  const [
    accounts,
    transactions,
    categories,
    rules,
    budgets,
    monthlySnapshots,
    netWorthSnapshots,
    exchangeRates,
    accountBalances,
    securities,
    securityPrices,
    securityEvents,
    holdingSnapshots,
    investmentTransactions,
  ] = await Promise.all([
    getPrisma().account.count(),
    getPrisma().transaction.count(),
    getPrisma().category.count(),
    getPrisma().rule.count(),
    getPrisma().categoryBudget.count(),
    getPrisma().monthlySnapshot.count(),
    getPrisma().netWorthSnapshot.count(),
    getPrisma().exchangeRate.count(),
    getPrisma().accountBalance.count(),
    getPrisma().security.count(),
    getPrisma().securityPrice.count(),
    getPrisma().securityEvent.count(),
    getPrisma().holdingSnapshot.count(),
    getPrisma().investmentTransaction.count(),
  ]);

  return {
    accounts,
    transactions,
    categories,
    rules,
    budgets,
    monthlySnapshots,
    netWorthSnapshots,
    exchangeRates,
    accountBalances,
    securities,
    securityPrices,
    securityEvents,
    holdingSnapshots,
    investmentTransactions,
  };
}
