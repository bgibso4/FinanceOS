import type { ReactNode } from 'react';
import { ds } from '@/lib/design-system';

export function MetricStrip({ children }: { children: ReactNode }) {
  return (
    <div
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px rounded-xl overflow-hidden"
      style={{ background: 'var(--border)' }}
    >
      {children}
    </div>
  );
}

export function MetricCell({
  label,
  value,
  valueClassName = 'text-[var(--text-primary)]',
  change,
  footnote,
  children,
}: {
  label: string;
  value: ReactNode;
  valueClassName?: string;
  change?: ReactNode;
  footnote?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="bg-[var(--bg-card)] px-7 pt-6 pb-5 transition-colors hover:bg-[var(--bg-elevated)]">
      <div className="text-[11px] font-medium text-[var(--text-muted)] uppercase tracking-[0.8px] mb-3.5">
        {label}
      </div>
      <div
        className={`text-[28px] font-mono font-medium tracking-tight leading-none ${valueClassName}`}
      >
        {value}
      </div>
      <div className="mt-2">{change}</div>
      {footnote}
      {children}
    </div>
  );
}

/** Stands in for a ChangeIndicator when there is nothing to compare against. */
export function NoComparison({ label = 'No prior data' }: { label?: string }) {
  return <span className={`text-xs ${ds.text.muted}`}>{label}</span>;
}

export function ChangeIndicator({
  value,
  format,
  suffix = '',
  inverted = false,
  neutralBelow = 0,
}: {
  value: number;
  format: (abs: number) => string;
  suffix?: string;
  inverted?: boolean;
  neutralBelow?: number;
}) {
  if (Math.abs(value) < neutralBelow) {
    return <NoComparison label="No change" />;
  }

  // Zero counts as "up" so a neutralBelow of 0 still reads as a non-negative change.
  const isUp = value >= 0;
  const isGood = inverted ? value < 0 : isUp;

  return (
    <span
      className={`text-xs font-medium font-mono ${isGood ? 'text-[var(--green)]' : 'text-[var(--red)]'}`}
    >
      {isUp ? '↑' : '↓'} {format(Math.abs(value))}
      {suffix}
    </span>
  );
}
