import type { Ref } from 'react';
import { cn } from '@/lib/cn';

type FilterButtonProps = {
  ref?: Ref<HTMLButtonElement>;
  open: boolean;
  /** Filters in use: shown as a badge when above zero. */
  count: number;
  onClick(): void;
};

/** The round funnel button that opens a filter popover. */
export function FilterButton({ ref, open, count, onClick }: FilterButtonProps) {
  return (
    <button
      ref={ref}
      aria-expanded={open}
      aria-label="Filters"
      className={cn(
        'relative grid h-11 w-11 flex-none place-items-center rounded-full border shadow-[0_4px_14px_rgba(0,0,0,0.10)] transition-[background-color,color,transform,box-shadow] duration-200 hover:-translate-y-px hover:shadow-[0_8px_26px_rgba(0,0,0,0.2)] motion-reduce:transition-none motion-reduce:hover:translate-y-0',
        open
          ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
          : 'border-[var(--border-hover)] bg-[var(--bg-card)] text-[var(--text-primary)]'
      )}
      title="Filters"
      type="button"
      onClick={onClick}
    >
      <svg
        aria-hidden="true"
        fill="none"
        height="18"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
        viewBox="0 0 24 24"
        width="18"
      >
        <path d="M3 5h18l-7 8.5V19l-4 2v-7.5z" />
      </svg>
      {count > 0 && (
        <span
          className={cn(
            'absolute -right-1 -top-1 rounded-[9px] border-2 border-[var(--bg-base)] px-1.5 text-[11px] font-semibold leading-4',
            open ? 'bg-white text-[var(--accent)]' : 'bg-[var(--accent)] text-white'
          )}
        >
          {count}
        </span>
      )}
    </button>
  );
}
