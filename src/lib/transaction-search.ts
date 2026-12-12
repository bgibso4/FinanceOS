import type { PrismaClient } from '@prisma/client';
import { dayOf, withinDays } from './analytics';
import { loadCurrencySettings, toBase } from './currency';
import { resolveDateRange } from './filters';
import { UNCATEGORIZED, filterWhere, matchesSearchText, matchesTags } from './transaction-filters';
import { TX_ROW_INCLUDE, netAmount, toTxRow, type TxRow } from './transaction-rows';
import type { DateRangePreset, FilterParams } from './types';

export type SearchSummary = { count: number; moneyIn: number; moneyOut: number };
export type SearchCounts = {
  categories: Record<string, number>;
  accounts: Record<string, number>;
};

const toCents = (n: number) => Math.round(n * 100) / 100;

/** The transactions a filter names, with a summary of them and per-list counts for the filter menus. */
export async function searchTransactions(
  prisma: PrismaClient,
  filters: FilterParams,
  preset: DateRangePreset
): Promise<{ transactions: TxRow[]; summary: SearchSummary; counts: SearchCounts }> {
  const { startDate, endDate } = resolveDateRange(preset, filters.startDate, filters.endDate);
  const base = { date: { gte: startDate, lte: endDate }, isSplitParent: false };
  // Custom days are compared as strings, so a timezone never moves a row across the edge
  const inRange = (tx: {
    date: Date;
    tags: string | null;
    merchant: string;
    note: string | null;
  }) =>
    matchesTags(tx.tags, filters.tags) &&
    matchesSearchText(tx, filters.q) &&
    (preset !== 'custom' || withinDays(dayOf(tx.date), filters.startDate, filters.endDate));

  const [shown, categoryRows, accountRows, currency] = await Promise.all([
    prisma.transaction.findMany({
      where: { ...base, ...filterWhere(filters) },
      orderBy: { date: 'desc' },
      include: TX_ROW_INCLUDE,
    }),
    prisma.transaction.findMany({
      where: { ...base, ...filterWhere({ ...filters, categories: undefined }) },
      select: { date: true, tags: true, merchant: true, note: true, categoryId: true },
    }),
    prisma.transaction.findMany({
      where: { ...base, ...filterWhere({ ...filters, accounts: undefined }) },
      select: { date: true, tags: true, merchant: true, note: true, accountId: true },
    }),
    loadCurrencySettings(prisma),
  ]);

  const transactions = shown.filter(inRange).map(toTxRow);

  let moneyIn = 0;
  let moneyOut = 0;
  for (const tx of transactions) {
    if (tx.isTransfer || tx.isOffset) continue;
    const net = toBase(netAmount(tx), tx.account.currency, currency, dayOf(tx.date));
    if (net > 0) moneyIn += net;
    else moneyOut -= net;
  }

  const tally = <T>(rows: T[], key: (row: T) => string) => {
    const counts: Record<string, number> = {};
    for (const row of rows) counts[key(row)] = (counts[key(row)] ?? 0) + 1;
    return counts;
  };

  return {
    transactions,
    summary: { count: transactions.length, moneyIn: toCents(moneyIn), moneyOut: toCents(moneyOut) },
    counts: {
      categories: tally(categoryRows.filter(inRange), (r) => r.categoryId ?? UNCATEGORIZED),
      accounts: tally(accountRows.filter(inRange), (r) => r.accountId),
    },
  };
}
