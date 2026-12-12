'use client';

import { ChipRow } from '@/components/ui/filter-chip-row';
import { COMPARE_SHORT, periodLabel } from '@/lib/analytics-period';
import { capped, type AnalyticsQuery } from '@/lib/analytics-query';

type FilterChipsProps = {
  query: AnalyticsQuery;
  /** Names of the category picks, in order (a fully ticked group is one name). */
  categoryNames: string[];
  /** Names of the picked accounts, in order. */
  accountNames: string[];
  onChange(q: AnalyticsQuery): void;
};

type Chip = { kind: string; text: string; clear?: Partial<AnalyticsQuery> };

/** Period and comparison always, then one capped chip per filter in use, each with ✕. */
export function FilterChips({ query, categoryNames, accountNames, onChange }: FilterChipsProps) {
  const chips: Chip[] = [
    { kind: 'Period', text: periodLabel(query.period) },
    { kind: 'vs', text: COMPARE_SHORT[query.vs] },
  ];
  if (query.categories.length)
    chips.push({ kind: 'Category', text: capped(categoryNames), clear: { categories: [] } });
  if (query.accounts.length)
    chips.push({ kind: 'Account', text: capped(accountNames), clear: { accounts: [] } });
  if (query.tags.length) chips.push({ kind: 'Tag', text: capped(query.tags), clear: { tags: [] } });
  if (query.merchant)
    chips.push({ kind: 'Merchant', text: `contains “${query.merchant}”`, clear: { merchant: '' } });
  if (query.outside)
    chips.push({ kind: 'Incl.', text: 'outside budget', clear: { outside: false } });

  return (
    <ChipRow
      chips={chips.map(({ kind, text, clear }) => ({
        kind,
        text,
        onClear: clear && (() => onChange({ ...query, ...clear })),
      }))}
    />
  );
}
