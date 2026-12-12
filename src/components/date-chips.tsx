'use client';

import React from 'react';
import { DATE_PRESETS } from '@/lib/filters';
import { DateRangePreset } from '@/lib/types';

const dateInputClass =
  'text-xs border border-[var(--border)] rounded-md px-2 py-1 h-7 bg-[var(--bg-card)] text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]';

/** The date range chips, plus the From/To row while Custom Range is picked. */
export function DateChips({
  preset,
  startDate,
  endDate,
  onPick,
  onCustom,
}: {
  preset: DateRangePreset;
  startDate: string;
  endDate: string;
  onPick: (preset: DateRangePreset) => void;
  onCustom: (start: string, end: string) => void;
}) {
  return (
    <div>
      <div className="flex items-center gap-0.5 overflow-x-auto pb-0.5">
        {DATE_PRESETS.map((p) => (
          <button
            key={p.id}
            className={`px-2.5 py-1 text-xs font-medium rounded-full whitespace-nowrap transition-colors ${
              preset === p.id
                ? 'bg-[var(--text-primary)] text-[var(--bg-base)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
            }`}
            onClick={() => onPick(p.id)}
          >
            {p.label}
          </button>
        ))}
      </div>

      {preset === 'custom' && (
        <div className="flex items-center gap-2 mt-2 pt-2 border-t border-[var(--border)]">
          <label className="text-xs text-[var(--text-secondary)] font-medium">From:</label>
          <input
            className={dateInputClass}
            type="date"
            value={startDate}
            onChange={(e) => onCustom(e.target.value, endDate)}
          />
          <label className="text-xs text-[var(--text-secondary)] font-medium">To:</label>
          <input
            className={dateInputClass}
            type="date"
            value={endDate}
            onChange={(e) => onCustom(startDate, e.target.value)}
          />
        </div>
      )}
    </div>
  );
}
