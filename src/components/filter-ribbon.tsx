'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { DateChips } from '@/components/date-chips';
import { DEFAULT_DATE_PRESET } from '@/lib/filters';
import { DateRangePreset } from '@/lib/types';

type Option = { id: string; name: string };

/** `defaultPreset` is the range the page loads when the URL names none. */
export function FilterRibbon({
  defaultPreset = DEFAULT_DATE_PRESET,
}: {
  defaultPreset?: DateRangePreset;
}) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [accounts, setAccounts] = useState<Option[]>([]);
  const [tags, setTags] = useState<{ id: string; name: string; color: string }[]>([]);
  const [showFilters, setShowFilters] = useState(false);

  useEffect(() => {
    fetch('/api/accounts')
      .then((r) => r.json())
      .then((data) => setAccounts(data.accounts?.filter((a: any) => a.isActive !== false) ?? []))
      .catch(() => {});
    fetch('/api/tags')
      .then((r) => r.json())
      .then((data) => setTags(data.tags ?? []))
      .catch(() => {});
  }, []);

  const preset = (params.get('preset') as DateRangePreset) ?? defaultPreset;
  const selectedAccount = params.get('account') ?? '';
  const selectedTag = params.get('tag') ?? '';
  const startDate = params.get('startDate') ?? '';
  const endDate = params.get('endDate') ?? '';

  const updateParams = (entries: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    Object.entries(entries).forEach(([key, value]) => {
      if (value === null || value === '') next.delete(key);
      else next.set(key, value);
    });
    router.push(`${pathname}?${next.toString()}`);
  };

  const activeFiltersCount = [selectedAccount, selectedTag].filter(Boolean).length;

  return (
    <div className="bg-[var(--bg-card)] border border-[var(--border)] rounded-lg mb-6">
      <div className="px-3 py-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <DateChips
            endDate={endDate}
            preset={preset}
            startDate={startDate}
            onCustom={(start, end) => updateParams({ startDate: start, endDate: end })}
            onPick={(p) =>
              // Clear custom dates when switching to a preset
              updateParams(
                p === 'custom' ? { preset: p } : { preset: p, startDate: null, endDate: null }
              )
            }
          />

          {/* Filter Toggle + Account Quick Select */}
          <div className="flex items-center gap-1.5">
            {/* Account Quick Filter */}
            <select
              className="text-xs border border-[var(--border)] rounded-md px-2 py-1 h-7 bg-[var(--bg-card)] text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              value={selectedAccount}
              onChange={(e) => updateParams({ account: e.target.value || null })}
            >
              <option value="">All Accounts</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>

            {/* Tag Quick Filter */}
            {tags.length > 0 && (
              <select
                className="text-xs border border-[var(--border)] rounded-md px-2 py-1 h-7 bg-[var(--bg-card)] text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                value={selectedTag}
                onChange={(e) => updateParams({ tag: e.target.value || null })}
              >
                <option value="">All Tags</option>
                {tags.map((t) => (
                  <option key={t.id} value={t.name}>
                    {t.name}
                  </option>
                ))}
              </select>
            )}

            {/* Clear Filters */}
            {(selectedAccount || selectedTag || preset !== defaultPreset) && (
              <button
                className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] px-1.5 py-0.5"
                onClick={() =>
                  updateParams({
                    account: null,
                    tag: null,
                    preset: null,
                    startDate: null,
                    endDate: null,
                  })
                }
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
