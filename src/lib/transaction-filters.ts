import type { Prisma } from '@prisma/client';
import type { FilterParams } from './types';

/** Pseudo category id meaning "rows with no category". */
export const UNCATEGORIZED = 'uncategorized';

const AMOUNT_PATTERN = /^\d+(\.\d{1,2})?$/;

/**
 * The absolute amount a search term names, as people type it ("$43", "1,284.37", "-43.2").
 * Whole dollars span the dollar, [v, v+1); with cents, half a cent either side.
 * Min is inclusive, max exclusive. Null when the term is not an amount.
 */
export function parseAmountQuery(q: string): { min: number; max: number } | null {
  const text = q.replace(/[$,\s]/g, '').replace(/^[+-]/, '');
  if (!AMOUNT_PATTERN.test(text)) return null;
  if (!text.includes('.')) return { min: Number(text), max: Number(text) + 1 };
  const cents = Math.round(Number(text) * 100);
  return { min: (cents * 10 - 5) / 1000, max: (cents * 10 + 5) / 1000 };
}

/** Rows whose merchant or note contains the term, or whose amount (either sign) matches it. */
export function searchWhere(q: string): Prisma.TransactionWhereInput {
  const range = parseAmountQuery(q);
  return {
    OR: [
      { merchant: { contains: q } },
      { note: { contains: q } },
      ...(range
        ? [
            { amount: { gte: range.min, lt: range.max } },
            { amount: { gt: -range.max, lte: -range.min } },
          ]
        : []),
    ],
  };
}

/**
 * Prisma's `contains` is a LIKE, so a "%" or "_" in the term acts as a wildcard and can only
 * widen the SQL match. For such terms (never amounts) this re-checks the text literally.
 */
export function matchesSearchText(
  tx: { merchant: string; note: string | null },
  q?: string
): boolean {
  if (!q || !/[%_]/.test(q)) return true;
  const needle = q.toLowerCase();
  return [tx.merchant, tx.note ?? ''].some((text) => text.toLowerCase().includes(needle));
}

/**
 * The SQL part of the shared filter rules: accounts, categories and merchant.
 * Tags live in a JSON string column, so they are checked in JS with matchesTags.
 * SQLite's LIKE ignores ASCII case, so merchant needs no `mode`.
 * `q` becomes a LIKE too: callers must also apply matchesSearchText so "%" and "_" stay literal.
 */
export function filterWhere(f: FilterParams): Prisma.TransactionWhereInput {
  const where: Prisma.TransactionWhereInput = {};
  if (f.accounts) where.accountId = { in: f.accounts };
  if (f.categories) {
    const ids = f.categories.filter((id) => id !== UNCATEGORIZED);
    if (ids.length === f.categories.length) where.categoryId = { in: ids };
    else where.OR = [{ categoryId: null }, ...(ids.length ? [{ categoryId: { in: ids } }] : [])];
  }
  if (f.merchant) where.merchant = { contains: f.merchant };
  if (f.q) where.AND = [searchWhere(f.q)];
  return where;
}

/** True when no tags are wanted, or the stored JSON array holds any wanted tag. */
export function matchesTags(stored: string | null, wanted?: string[]): boolean {
  if (!wanted?.length) return true;
  if (!stored) return false;
  try {
    const tags: unknown = JSON.parse(stored);
    return Array.isArray(tags) && wanted.some((t) => tags.includes(t));
  } catch {
    return false;
  }
}
