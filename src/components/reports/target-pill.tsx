'use client';

import { useRef, useState, type KeyboardEvent } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/cn';

const PILL =
  'rounded-lg border border-[var(--border-hover)] bg-[var(--bg-card)] px-2.5 py-1 text-[13px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]';

/** Whole percent 0–100, null when empty; undefined when the entry isn't a valid target. */
function parseTarget(text: string): number | null | undefined {
  if (text.trim() === '') return null;
  const n = Number(text);
  if (!Number.isFinite(n) || n < 0 || n > 100) return undefined;
  return Math.round(n);
}

/**
 * The savings-rate target, edited in place: click to type, Enter or blur saves, Escape cancels.
 * An empty entry clears the target. `onSave` resolves false when the save failed; the entry then
 * stays open, marked invalid, so it can be retried or cancelled.
 */
export function TargetPill({
  value,
  onSave,
}: {
  value: number | null;
  onSave: (pct: number | null) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  // Set once Enter or Escape has settled the edit, so the blur that follows does nothing.
  const settled = useRef(false);

  const open = () => {
    settled.current = false;
    setInvalid(false);
    setDraft(value === null ? '' : String(value));
  };
  const close = () => {
    settled.current = true;
    setDraft(null);
  };

  const commit = async (keepOpenIfInvalid: boolean) => {
    if (settled.current || draft === null) return;
    const pct = parseTarget(draft);
    if (pct === undefined) {
      if (keepOpenIfInvalid) setInvalid(true);
      else close();
      return;
    }
    settled.current = true;
    if (pct === value || (await onSave(pct))) {
      setDraft(null);
      return;
    }
    settled.current = false;
    setInvalid(true);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') void commit(true);
    if (e.key === 'Escape') close();
  };

  if (draft !== null) {
    return (
      <span className="flex items-center gap-2 text-[13px] text-[var(--text-secondary)]">
        Target savings rate
        <span className="relative">
          <Input
            autoFocus
            aria-invalid={invalid}
            aria-label="Target savings rate"
            className={cn('h-8 w-20 pr-6 text-[13px]', invalid && 'border-[var(--red)]')}
            max={100}
            min={0}
            step={1}
            type="number"
            value={draft}
            onBlur={() => void commit(false)}
            onChange={(e) => {
              setInvalid(false);
              setDraft(e.target.value);
            }}
            onKeyDown={onKeyDown}
          />
          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-[var(--text-muted)]">
            %
          </span>
        </span>
      </span>
    );
  }

  if (value === null) {
    return (
      <button className={PILL} onClick={open}>
        Set a target<i className="ml-1.5 not-italic text-xs text-[var(--text-muted)]">✎</i>
      </button>
    );
  }

  return (
    <span className="flex items-center gap-2 text-[13px] text-[var(--text-secondary)]">
      Target savings rate
      <button aria-label={`Target savings rate ${value}%, edit`} className={PILL} onClick={open}>
        {value}%<i className="ml-1.5 not-italic text-xs text-[var(--text-muted)]">✎</i>
      </button>
    </span>
  );
}
