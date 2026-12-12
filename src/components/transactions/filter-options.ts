import { UNCATEGORIZED } from '@/lib/transaction-filters';
import type { Category } from './types';

type AccountRow = { id: string; name: string; isActive: boolean };

/**
 * The accounts the Account filter lists: active ones, plus closed ones that still have
 * transactions in view or are ticked, so a tick can always be undone. Sorted by name.
 */
export function accountOptions(
  accounts: AccountRow[],
  counts: Record<string, number>,
  selected: string[]
): { id: string; name: string; count: number }[] {
  return accounts
    .filter((a) => a.isActive || (counts[a.id] ?? 0) > 0 || selected.includes(a.id))
    .map((a) => ({
      id: a.id,
      name: a.isActive ? a.name : `${a.name} (closed)`,
      count: counts[a.id] ?? 0,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Counts for the Category filter: each top-level category's own count plus its children's.
 * Children and UNCATEGORIZED keep their own counts.
 */
export function groupCounts(
  categories: Category[],
  counts: Record<string, number>
): Record<string, number> {
  const result: Record<string, number> = { ...counts };
  for (const c of categories) {
    if (c.parentId || c.id === UNCATEGORIZED) continue;
    result[c.id] =
      (counts[c.id] ?? 0) +
      categories
        .filter((child) => child.parentId === c.id)
        .reduce((sum, child) => sum + (counts[child.id] ?? 0), 0);
  }
  return result;
}
