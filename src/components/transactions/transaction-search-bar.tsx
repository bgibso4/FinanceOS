'use client';

import { useEffect, type RefObject } from 'react';
import { DateChips } from '@/components/date-chips';
import { FilterButton } from '@/components/ui/filter-button';
import type { DateRangePreset } from '@/lib/types';
import type { TransactionQuery } from './use-transaction-query';

type TransactionSearchBarProps = {
  searchText: string;
  onSearchText(text: string): void;
  onClearSearch(): void;
  query: TransactionQuery;
  onPickPreset(preset: DateRangePreset): void;
  onCustom(startDate: string, endDate: string): void;
  /** Lists with picks: the funnel's badge. */
  filterCount: number;
  panelOpen: boolean;
  onTogglePanel(): void;
  filterButtonRef: RefObject<HTMLButtonElement | null>;
  inputRef: RefObject<HTMLInputElement | null>;
};

/** Typing here shouldn't jump to search: fields, and anything inside a dialog (the drawer, the panel). */
function typingElsewhere(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
    target.closest('[role="dialog"]') !== null
  );
}

/** "/" anywhere else on the page focuses the box. */
function useSlashToFocus(inputRef: RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || typingElsewhere(e.target)) return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [inputRef]);
}

/**
 * All Transactions' bar: the search pill, the date chips centred, and the Filters funnel.
 * The Custom From/To row, when shown, takes the full width beneath.
 */
export function TransactionSearchBar({
  searchText,
  onSearchText,
  onClearSearch,
  query,
  onPickPreset,
  onCustom,
  filterCount,
  panelOpen,
  onTogglePanel,
  filterButtonRef,
  inputRef,
}: TransactionSearchBarProps) {
  useSlashToFocus(inputRef);

  return (
    // The second child is DateChips' strip: `safe center` centres the chips but scrolls from the
    // first one, not the middle, when they overflow.
    <div className="flex flex-wrap items-center gap-3 [&>:nth-child(2)]:[justify-content:safe_center]">
      <label
        className={`flex h-10 min-w-0 flex-[0_1_340px] items-center gap-2 rounded-full border bg-[var(--bg-card)] px-3.5 ${
          searchText
            ? 'border-[color-mix(in_srgb,var(--accent)_55%,transparent)]'
            : 'border-[var(--border-hover)]'
        } focus-within:border-[color-mix(in_srgb,var(--accent)_55%,transparent)]`}
      >
        <svg
          aria-hidden="true"
          className="flex-none text-[var(--text-muted)]"
          fill="none"
          height="14"
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth="2"
          viewBox="0 0 24 24"
          width="14"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
        <input
          ref={inputRef}
          aria-label="Search transactions"
          className="min-w-0 flex-1 bg-transparent text-[13px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
          placeholder="Search transactions"
          type="text"
          value={searchText}
          onChange={(e) => onSearchText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClearSearch();
          }}
        />
        {searchText ? (
          <button
            aria-label="Clear search"
            className="grid h-5 w-5 flex-none place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            title="Clear search · Esc"
            type="button"
            onClick={onClearSearch}
          >
            <svg
              aria-hidden="true"
              fill="none"
              height="10"
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="2.4"
              viewBox="0 0 24 24"
              width="10"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        ) : (
          <kbd className="flex-none rounded border border-[var(--border-hover)] px-[5px] py-px font-mono text-[10px] text-[var(--text-muted)]">
            /
          </kbd>
        )}
      </label>

      <DateChips
        endDate={query.endDate}
        preset={query.preset}
        startDate={query.startDate}
        onCustom={onCustom}
        onPick={onPickPreset}
      />

      <FilterButton
        ref={filterButtonRef}
        count={filterCount}
        open={panelOpen}
        onClick={onTogglePanel}
      />
    </div>
  );
}
