'use client';

import type { RefObject } from 'react';
import { CategoryPicker } from '@/components/analytics/category-picker';
import { TickListSection } from '@/components/analytics/tick-row';
import { ChipRow } from '@/components/ui/filter-chip-row';
import { FilterPopover, FilterSection } from '@/components/ui/filter-popover';
import { HeaderFilter } from '@/components/ui/header-filter';
import { capped } from '@/lib/analytics-query';
import { picksFor } from '@/lib/analytics-series';
import type { Category } from './types';
import type { TransactionList, TransactionQuery } from './use-transaction-query';

type AccountOption = { id: string; name: string; count: number };

type TransactionFiltersProps = {
  open: boolean;
  onClose(): void;
  /** The funnel button: the panel grows from it. */
  anchorRef: RefObject<HTMLElement | null>;
  query: TransactionQuery;
  onList(list: TransactionList, ids: string[]): void;
  onClearAll(): void;
  categories: Category[];
  /** The accounts to offer, with their row counts (see accountOptions). */
  accounts: AccountOption[];
  tags: string[];
  /** Row counts by category id, groups summed (see groupCounts). */
  categoryCounts: Record<string, number>;
};

/** The picked categories as the chip, panel and header show them: a whole group is one name. */
const categoryNames = (ids: string[], categories: Category[]) =>
  picksFor(ids, categories).map((p) => p.label);

/** The category checklist with row counts, shared by the panel and the column header. */
function CategoryChecklist({
  query,
  onList,
  categories,
  categoryCounts,
}: ListProps & { categories: Category[]; categoryCounts: Record<string, number> }) {
  return (
    <CategoryPicker
      asideFor={(id) => String(categoryCounts[id] ?? 0)}
      categories={categories}
      selected={query.categories}
      onChange={(ids) => onList('categories', ids)}
    />
  );
}

/** The Transactions filters in the shared glass popover: categories, accounts and tags. */
export function TransactionFilters({
  open,
  onClose,
  anchorRef,
  query,
  onList,
  onClearAll,
  categories,
  accounts,
  tags,
  categoryCounts,
}: TransactionFiltersProps) {
  const picked = categoryNames(query.categories, categories);
  const nothingSet =
    !query.q && !query.categories.length && !query.accounts.length && !query.tags.length;

  return (
    <FilterPopover
      anchorRef={anchorRef}
      clearDisabled={nothingSet}
      open={open}
      onClearAll={onClearAll}
      onClose={onClose}
    >
      <FilterSection
        collapsible
        emptySummary={`Any · ${categories.length}`}
        summary={picked.length ? capped(picked) : undefined}
        title="Categories"
      >
        <CategoryChecklist
          categories={categories}
          categoryCounts={categoryCounts}
          query={query}
          onList={onList}
        />
      </FilterSection>

      <TickListSection
        items={accounts.map((a) => ({ id: a.id, label: a.name, aside: String(a.count) }))}
        picked={query.accounts}
        title="Accounts"
        onChange={(ids) => onList('accounts', ids)}
      />

      <TickListSection
        items={tags.map((t) => ({ id: t, label: t }))}
        picked={query.tags}
        title="Tags"
        onChange={(ids) => onList('tags', ids)}
      />
    </FilterPopover>
  );
}

type ListProps = {
  query: TransactionQuery;
  onList(list: TransactionList, ids: string[]): void;
};

/** One chip per list with picks, each ✕ clearing its list, then Clear all. None: no row. */
export function TransactionFilterChips({
  query,
  onList,
  onClearAll,
  categories,
  accounts,
}: ListProps & { onClearAll(): void; categories: Category[]; accounts: AccountOption[] }) {
  const accountName = new Map(accounts.map((a) => [a.id, a.name]));
  const lists: { list: TransactionList; kind: string; names: string[] }[] = [
    {
      list: 'categories',
      kind: 'Category',
      names: categoryNames(query.categories, categories),
    },
    {
      list: 'accounts',
      kind: 'Account',
      names: query.accounts.map((id) => accountName.get(id) ?? id),
    },
    { list: 'tags', kind: 'Tag', names: query.tags },
  ];
  const chips = lists
    .filter(({ list }) => query[list].length)
    .map(({ list, kind, names }) => ({
      kind,
      text: capped(names),
      onClear: () => onList(list, []),
    }));
  if (!chips.length) return null;
  return <ChipRow chips={chips} onClearAll={onClearAll} />;
}

/** The Category and Account column headers' checklists, on the same lists as the panel. */
export function transactionHeaderFilters({
  query,
  onList,
  categories,
  categoryCounts,
  accounts,
}: ListProps & {
  categories: Category[];
  categoryCounts: Record<string, number>;
  accounts: AccountOption[];
}) {
  return {
    category: (
      <HeaderFilter
        count={categoryNames(query.categories, categories).length}
        label="Category"
        menu={
          <CategoryChecklist
            categories={categories}
            categoryCounts={categoryCounts}
            query={query}
            onList={onList}
          />
        }
        selected={new Set(query.categories)}
        onChange={(next) => onList('categories', [...next])}
      />
    ),
    account: (
      <HeaderFilter
        label="Account"
        options={accounts.map((a) => ({ value: a.id, label: a.name, count: a.count }))}
        selected={new Set(query.accounts)}
        onChange={(next) => onList('accounts', [...next])}
      />
    ),
  };
}
