'use client';

import { useEffect, useState, type RefObject } from 'react';
import { CategoryPicker } from '@/components/analytics/category-picker';
import { TickRow } from '@/components/analytics/tick-row';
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

const toggled = (list: string[], v: string) =>
  list.includes(v) ? list.filter((x) => x !== v) : [...list, v];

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
  // Keys the sections so each starts collapsed every time the panel opens.
  const [opened, setOpened] = useState(0);
  useEffect(() => {
    if (open) setOpened((n) => n + 1);
  }, [open]);
  const accountName = new Map(accounts.map((a) => [a.id, a.name]));
  const categoryNames = picksFor(query.categories, categories).map((p) => p.label);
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
        key={`categories-${opened}`}
        collapsible
        emptySummary={`Any · ${categories.length}`}
        summary={categoryNames.length ? capped(categoryNames) : undefined}
        title="Categories"
      >
        <CategoryPicker
          asideFor={(id) => String(categoryCounts[id] ?? 0)}
          categories={categories}
          selected={query.categories}
          onChange={(ids) => onList('categories', ids)}
        />
      </FilterSection>

      <FilterSection
        key={`accounts-${opened}`}
        collapsible
        emptySummary={`Any · ${accounts.length}`}
        summary={
          query.accounts.length
            ? capped(query.accounts.map((id) => accountName.get(id) ?? id))
            : undefined
        }
        title="Accounts"
      >
        {accounts.map((a) => (
          <TickRow
            key={a.id}
            aside={String(a.count)}
            checked={query.accounts.includes(a.id)}
            label={a.name}
            onToggle={() => onList('accounts', toggled(query.accounts, a.id))}
          />
        ))}
      </FilterSection>

      <FilterSection
        key={`tags-${opened}`}
        collapsible
        emptySummary={`Any · ${tags.length}`}
        summary={query.tags.length ? capped(query.tags) : undefined}
        title="Tags"
      >
        {tags.map((t) => (
          <TickRow
            key={t}
            checked={query.tags.includes(t)}
            label={t}
            onToggle={() => onList('tags', toggled(query.tags, t))}
          />
        ))}
      </FilterSection>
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
      names: picksFor(query.categories, categories).map((p) => p.label),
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
        label="Category"
        menu={
          <CategoryPicker
            asideFor={(id) => String(categoryCounts[id] ?? 0)}
            categories={categories}
            selected={query.categories}
            onChange={(ids) => onList('categories', ids)}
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
