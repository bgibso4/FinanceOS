'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  TRANSACTIONS_DATE_PRESET,
  filterSearchParams,
  isDateRangePreset,
  parseFilters,
} from '@/lib/filters';
import type { DateRangePreset } from '@/lib/types';

export const SEARCH_DEBOUNCE_MS = 300;

export type TransactionQuery = {
  q: string;
  preset: DateRangePreset;
  startDate: string;
  endDate: string;
  categories: string[];
  accounts: string[];
  tags: string[];
};

export type TransactionList = 'categories' | 'accounts' | 'tags';
type Range = { preset: DateRangePreset; startDate: string; endDate: string };

/** The URL parameter behind each list; the names parseFilters reads. */
const LIST_PARAM: Record<TransactionList, string> = {
  categories: 'category',
  accounts: 'account',
  tags: 'tag',
};

/**
 * All Transactions' filter state, kept in the URL. Typing is debounced into `q`; the first
 * search switches to All Time and remembers the chip it left, which clearing brings back.
 */
export function useTransactionQuery() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const filters = parseFilters(searchParams);
  const presetParam = searchParams.get('preset') ?? '';
  const query: TransactionQuery = {
    q: filters.q ?? '',
    preset: isDateRangePreset(presetParam) ? presetParam : TRANSACTIONS_DATE_PRESET,
    startDate: filters.startDate ?? '',
    endDate: filters.endDate ?? '',
    categories: filters.categories ?? [],
    accounts: filters.accounts ?? [],
    tags: filters.tags ?? [],
  };

  const [searchText, setTextState] = useState(query.q);
  const textRef = useRef(searchText);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const remembered = useRef<Range | null>(null);
  // Latest values for the timer callback, which outlives the render that scheduled it.
  const latest = useRef({ query, searchParams });
  latest.current = { query, searchParams };

  const setText = (text: string) => {
    textRef.current = text;
    setTextState(text);
  };

  const cancelPending = () => clearTimeout(timer.current);
  useEffect(() => cancelPending, []);

  // Follow the URL when q changes from outside, unless the user is mid-typing.
  useEffect(() => {
    if (timer.current === undefined && query.q !== textRef.current.trim()) setText(query.q);
  }, [query.q]);

  const write = useCallback(
    (mutate: (next: URLSearchParams) => void, how: 'push' | 'replace') => {
      const next = new URLSearchParams(latest.current.searchParams.toString());
      mutate(next);
      const qs = next.toString();
      router[how](qs ? `${pathname}?${qs}` : pathname);
    },
    [router, pathname]
  );

  const setRange = (next: URLSearchParams, r: Range) => {
    next.set('preset', r.preset);
    if (r.startDate) next.set('startDate', r.startDate);
    else next.delete('startDate');
    if (r.endDate) next.set('endDate', r.endDate);
    else next.delete('endDate');
  };

  const restoreRange = (next: URLSearchParams) => {
    const range = remembered.current ?? {
      preset: TRANSACTIONS_DATE_PRESET,
      startDate: '',
      endDate: '',
    };
    next.delete('q');
    setRange(next, range);
    remembered.current = null;
  };

  const applySearch = (text: string) => {
    timer.current = undefined;
    const trimmed = text.trim();
    const current = latest.current.query;
    if (!trimmed) {
      if (current.q) write(restoreRange, 'replace');
      else remembered.current = null;
      return;
    }
    if (trimmed === current.q) return;
    write((next) => {
      // A chip picked while this search was pending is already remembered: keep it, not All Time.
      if (!current.q && !remembered.current) {
        remembered.current = {
          preset: current.preset,
          startDate: current.startDate,
          endDate: current.endDate,
        };
        setRange(next, { preset: 'all-time', startDate: '', endDate: '' });
      }
      next.set('q', trimmed);
    }, 'replace');
  };

  const setSearchText = (text: string) => {
    setText(text);
    cancelPending();
    timer.current = setTimeout(() => applySearch(text), SEARCH_DEBOUNCE_MS);
  };

  const clearSearch = () => {
    cancelPending();
    timer.current = undefined;
    setText('');
    // Nothing applied yet (or nothing typed): the range is untouched, so there is nothing to restore.
    if (latest.current.query.q) write(restoreRange, 'push');
    else remembered.current = null;
  };

  /** A range picked while searching, or while a search is still pending, is the one to return to. */
  const pickRange = (r: Range) => {
    if (query.q || textRef.current.trim()) remembered.current = r;
    write((next) => setRange(next, r), 'push');
  };

  /** Custom keeps the dates it has; any other chip drops them. */
  const pickPreset = (preset: DateRangePreset) =>
    pickRange(
      preset === 'custom'
        ? { preset, startDate: query.startDate, endDate: query.endDate }
        : { preset, startDate: '', endDate: '' }
    );

  const setCustom = (startDate: string, endDate: string) =>
    pickRange({ preset: 'custom', startDate, endDate });

  const setList = (list: TransactionList, ids: string[]) =>
    write((next) => {
      next.delete(LIST_PARAM[list]);
      ids.forEach((id) => next.append(LIST_PARAM[list], id));
    }, 'push');

  const clearAll = () => {
    cancelPending();
    timer.current = undefined;
    setText('');
    write((next) => {
      Object.values(LIST_PARAM).forEach((p) => next.delete(p));
      if (query.q) restoreRange(next);
      else {
        next.delete('q');
        remembered.current = null;
      }
    }, 'push');
  };

  const apiParams = useMemo(() => {
    const sp = filterSearchParams({
      q: query.q,
      startDate: query.startDate,
      endDate: query.endDate,
      categories: query.categories,
      accounts: query.accounts,
      tags: query.tags,
    });
    sp.set('preset', query.preset);
    return sp;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams.toString()]);

  return {
    query,
    searchText,
    setSearchText,
    clearSearch,
    pickPreset,
    setCustom,
    setList,
    clearAll,
    apiParams,
  };
}
