import type { Prisma } from '@prisma/client';
import type { RateBook } from './fx/rate-book';
import { isoDay } from './investments/dates';

/** A transaction's currency is its account's; linked rows load it so they can carry it too. */
const WITH_CURRENCY = { include: { account: { select: { currency: true } } } } as const;

export const TX_ROW_INCLUDE = {
  category: true,
  account: true,
  linkedTransaction: WITH_CURRENCY,
  offsetTransactions: WITH_CURRENCY,
  parentTransaction: {
    select: {
      id: true,
      amount: true,
      merchant: true,
      splitParts: {
        select: { id: true, amount: true, categoryId: true, note: true, category: true },
      },
    },
  },
} as const;

type Priced = { amount: unknown; date: Date; account: { currency: string } };

/** A linked row as the client gets it: its own amount and currency. */
const linkedRow = <L extends Priced>({ account, ...l }: L) => ({
  ...l,
  amount: Number(l.amount),
  currency: account.currency,
});

/**
 * A linked row's amount in `currency`, at the rate on the day it posted: a payback
 * is worth what it was worth when it arrived.
 */
export const amountIn = (
  row: { amount: number; currency: string; date: Date },
  currency: string,
  rates: RateBook
): number => rates.convert(row.amount, row.currency, currency, isoDay(row.date));

/**
 * Shape a Prisma transaction row (with TX_ROW_INCLUDE) for the client: parse `tags`, give it
 * and its linked rows their `currency`, and `net` it of its offsets in its own currency.
 */
export function toTxRow<
  T extends Priced & {
    tags: string | null;
    isOffset: boolean;
    linkedTransaction: Priced | null;
    offsetTransactions: Priced[];
  },
>(t: T, rates: RateBook) {
  const currency = t.account.currency;
  const amount = Number(t.amount);
  const offsetTransactions = t.offsetTransactions.map(linkedRow);
  const net = t.isOffset
    ? amount
    : offsetTransactions.reduce((sum, o) => sum + amountIn(o, currency, rates), amount);
  return {
    ...t,
    amount,
    currency,
    net,
    tags: t.tags ? (JSON.parse(t.tags) as string[]) : [],
    linkedTransaction: t.linkedTransaction && linkedRow(t.linkedTransaction),
    offsetTransactions,
  };
}

/** A transaction as `toTxRow` shapes it server-side (`date` is still a `Date`; JSON turns it into the client `Tx`). */
export type TxRow = ReturnType<
  typeof toTxRow<Prisma.TransactionGetPayload<{ include: typeof TX_ROW_INCLUDE }>>
>;

/** Parse a row's `tags` JSON; null when it is present but malformed. Non-string entries are dropped. */
export function parseTagsStrict(raw: string | null | undefined): string[] | null {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((t): t is string => typeof t === 'string') : [];
  } catch {
    return null;
  }
}

/** Like `parseTagsStrict`, but a malformed value reads as no tags. */
export function parseTags(raw: string | null | undefined): string[] {
  return parseTagsStrict(raw) ?? [];
}
