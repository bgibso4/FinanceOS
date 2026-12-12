'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import type { Category } from '@/components/transactions/types';
import { FilterPopover, FilterSection } from '@/components/ui/filter-popover';
import { Input } from '@/components/ui/input';
import {
  COMPARE_LABELS,
  KIND_LABELS,
  periodLabel,
  switchKind,
  type CompareKind,
  type PeriodKind,
} from '@/lib/analytics-period';
import { activeFilterCount, capped, type AnalyticsQuery } from '@/lib/analytics-query';
import { picksFor } from '@/lib/analytics-series';
import { byName } from '@/lib/sort-by-name';
import { CategoryPicker } from './category-picker';
import { TickRow } from './tick-row';

/** P6: the merchant box applies this long after typing stops, so keystrokes don't refetch. */
const MERCHANT_DELAY_MS = 300;

type FilterPanelProps = {
  open: boolean;
  query: AnalyticsQuery;
  onChange(q: AnalyticsQuery): void;
  onClose(): void;
  categories: Category[];
  accounts: { id: string; name: string }[];
  tags: string[];
  /** The figure shown beside a category group (by group id, or UNCATEGORIZED). */
  asideFor(id: string): string;
  today: string;
  /** The button that opens the panel: pressing it isn't an "outside" click. */
  anchorRef: RefObject<HTMLElement | null>;
};

const toggled = (list: string[], v: string) =>
  list.includes(v) ? list.filter((x) => x !== v) : [...list, v];

/**
 * The Analytics filters, inside the shared glass popover (spec section 4). Picks apply at once
 * through `onChange` and never close it; the popover calls `onClose` when dismissed.
 */
export function FilterPanel({
  open,
  query,
  onChange,
  onClose,
  categories,
  accounts,
  tags,
  asideFor,
  today,
  anchorRef,
}: FilterPanelProps) {
  // The merchant box applies later; it must build on the query as it is then.
  const latest = useRef({ query, onChange });
  latest.current = { query, onChange };
  const [merchantBox, setMerchantBox] = useState(0);
  // Keys the collapsible sections so each starts closed every time the panel opens.
  const [opened, setOpened] = useState(0);
  useEffect(() => {
    if (open) setOpened((n) => n + 1);
  }, [open]);
  const set = (patch: Partial<AnalyticsQuery>) => onChange({ ...query, ...patch });
  const { period } = query;
  const setCustom = (start: string, end: string) => {
    if (!start || !end || start > end || end > today) return;
    set({ period: { kind: 'custom', anchor: end.slice(0, 7), custom: { start, end } } });
  };
  const accountName = new Map(accounts.map((a) => [a.id, a.name]));
  const pickNames = picksFor(query.categories, categories).map((p) => p.label);

  return (
    <FilterPopover
      anchorRef={anchorRef}
      clearDisabled={activeFilterCount(query) === 0}
      open={open}
      onClearAll={() => {
        set({ categories: [], accounts: [], tags: [], merchant: '', outside: false });
        // A fresh box drops typing not yet applied, even when the merchant was already empty.
        setMerchantBox((n) => n + 1);
      }}
      onClose={onClose}
    >
      <FilterSection summary={periodLabel(period)} title="Period">
        <Pills
          current={period.kind}
          labels={KIND_LABELS}
          onPick={(kind: PeriodKind) => set({ period: switchKind(period, kind, today) })}
        />
        {period.kind === 'custom' && period.custom && (
          <div className="mt-2 flex gap-1.5">
            <DateField
              label="From"
              max={period.custom.end}
              value={period.custom.start}
              onChange={(start) => setCustom(start, period.custom!.end)}
            />
            <DateField
              label="To"
              max={today}
              min={period.custom.start}
              value={period.custom.end}
              onChange={(end) => setCustom(period.custom!.start, end)}
            />
          </div>
        )}
      </FilterSection>

      <FilterSection title="Compared with">
        <Pills
          current={query.vs}
          labels={COMPARE_LABELS}
          onPick={(vs: CompareKind) => set({ vs })}
        />
      </FilterSection>

      <FilterSection
        key={`categories-${opened}`}
        collapsible
        emptySummary={`Any · ${categories.length}`}
        summary={pickNames.length ? capped(pickNames) : undefined}
        title="Categories"
      >
        <CategoryPicker
          asideFor={asideFor}
          categories={categories}
          selected={query.categories}
          onChange={(ids) => set({ categories: ids })}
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
        {[...accounts].sort(byName).map((a) => (
          <TickRow
            key={a.id}
            checked={query.accounts.includes(a.id)}
            label={a.name}
            onToggle={() => set({ accounts: toggled(query.accounts, a.id) })}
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
            onToggle={() => set({ tags: toggled(query.tags, t) })}
          />
        ))}
      </FilterSection>

      <FilterSection>
        <OutsideSwitch checked={query.outside} onChange={(outside) => set({ outside })} />
      </FilterSection>

      <FilterSection summary={query.merchant ? `“${query.merchant}”` : undefined} title="Merchant">
        <MerchantInput
          key={merchantBox}
          value={query.merchant}
          onApply={(merchant) => latest.current.onChange({ ...latest.current.query, merchant })}
        />
      </FilterSection>
    </FilterPopover>
  );
}

function OutsideSwitch({ checked, onChange }: { checked: boolean; onChange(on: boolean): void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div>
        <div className="text-[13px] text-text-primary">Include outside budget</div>
        <div className="text-[12px] text-text-muted">
          Spending you kept out of your monthly numbers
        </div>
      </div>
      <button
        aria-checked={checked}
        aria-label="Include outside budget"
        className={`relative h-5 w-[34px] flex-none rounded-full transition-colors ${
          checked ? 'bg-accent' : 'bg-[var(--border-hover)]'
        }`}
        role="switch"
        type="button"
        onClick={() => onChange(!checked)}
      >
        <span
          aria-hidden="true"
          className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
            checked ? 'translate-x-[14px]' : ''
          }`}
        />
      </button>
    </div>
  );
}

function Pills<K extends string>({
  labels,
  current,
  onPick,
}: {
  labels: Record<K, string>;
  current: K;
  onPick(k: K): void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {(Object.keys(labels) as K[]).map((k) => {
        const on = k === current;
        return (
          <button
            key={k}
            aria-pressed={on}
            className={`rounded-full border px-3 py-1 text-[13px] transition-colors ${
              on
                ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                : 'border-[var(--border-hover)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
            type="button"
            onClick={() => onPick(k)}
          >
            {labels[k]}
          </button>
        );
      })}
    </div>
  );
}

function DateField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: string;
  min?: string;
  max: string;
  onChange(day: string): void;
}) {
  return (
    <Input
      aria-label={label}
      className="h-8 min-w-0 flex-1 px-2 text-[12px]"
      max={max}
      min={min}
      type="date"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/**
 * "Name contains", trimmed and applied once typing stops (P6). A text box, not a search box:
 * Esc in a search box clears it in Chrome and Safari, which would drop the filter as the panel closes.
 */
function MerchantInput({ value, onApply }: { value: string; onApply(v: string): void }) {
  const [text, setText] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The last value sent, so its echo back through `value` isn't taken for an outside change.
  const sent = useRef(value);

  useEffect(() => {
    if (value === sent.current) return;
    // Cleared from outside (Clear all, a chip's ✕): show it and drop any pending apply.
    sent.current = value;
    clearTimeout(timer.current);
    setText(value);
  }, [value]);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <Input
      aria-label="Merchant name contains"
      className="h-8 rounded-lg text-[13px]"
      placeholder="Name contains…"
      type="text"
      value={text}
      onChange={(e) => {
        const v = e.target.value;
        setText(v);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          const merchant = v.trim();
          if (merchant === sent.current) return;
          sent.current = merchant;
          onApply(merchant);
        }, MERCHANT_DELAY_MS);
      }}
    />
  );
}
