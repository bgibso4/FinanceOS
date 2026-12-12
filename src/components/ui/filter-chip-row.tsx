type Chip = { kind: string; text: string; onClear?: () => void };

/** The active-filter chips: a muted kind, the value, and ✕ on those that can be cleared. */
export function ChipRow({ chips, onClearAll }: { chips: Chip[]; onClearAll?: () => void }) {
  return (
    <ul aria-label="Active filters" className="flex flex-wrap items-center gap-1.5">
      {chips.map(({ kind, text, onClear }) => (
        <li
          key={kind}
          className={`inline-flex max-w-[340px] items-center gap-1.5 whitespace-nowrap rounded-lg border bg-bg-elevated py-[5px] pl-[11px] text-[13px] text-text-primary ${
            onClear ? 'border-accent/35 pr-[5px]' : 'border-[var(--border)] pr-[11px]'
          }`}
          data-added={onClear ? 'true' : undefined}
        >
          <span className="truncate">
            <span className="text-text-muted">{kind}</span> {text}
          </span>
          {onClear && (
            <button
              aria-label={`Clear ${kind} filter`}
              className="grid h-5 w-5 flex-none place-items-center rounded-[5px] text-text-muted hover:bg-accent/20 hover:text-text-primary"
              type="button"
              onClick={onClear}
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
          )}
        </li>
      ))}
      {onClearAll && (
        <li>
          <button
            className="px-1 text-[12px] text-text-muted hover:text-text-primary"
            type="button"
            onClick={onClearAll}
          >
            Clear all
          </button>
        </li>
      )}
    </ul>
  );
}
