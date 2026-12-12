'use client';

import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';

/** Gap between the funnel button and the card's edges. */
const EDGE_GAP_PX = 6;
/** The body's tallest, and the room kept between the card and the window's bottom. */
const BODY_MAX_PX = 470;
const BOTTOM_MARGIN_PX = 14;
/** The body never shrinks below this, however short the window. */
const BODY_MIN_PX = 96;

type FilterPopoverProps = {
  open: boolean;
  onClose(): void;
  /** The funnel button: the card grows from it, and pressing it isn't an "outside" press. */
  anchorRef: RefObject<HTMLElement | null>;
  onClearAll(): void;
  clearDisabled: boolean;
  children: ReactNode;
};

/**
 * The frosted filter card under its funnel button. Picks inside it apply at once and never
 * close it; Done, ✕, Esc and a press outside the card (and its anchor) call `onClose`.
 */
export function FilterPopover({
  open,
  onClose,
  anchorRef,
  onClearAll,
  clearDisabled,
  children,
}: FilterPopoverProps) {
  const cardRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const openerRef = useRef<HTMLElement | null>(null);
  // A portal needs the document, which the server render doesn't have.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const [place, setPlace] = useState({ top: 0, right: 0, bodyMax: BODY_MAX_PX });
  // Re-keys the body every time the card opens, so its collapsible sections start closed.
  const [opened, setOpened] = useState(0);
  useEffect(() => {
    if (open) setOpened((n) => n + 1);
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !mounted) return;
    // Follows the anchor through resizes and scrolls, and caps the body so Done stays on screen.
    const position = () => {
      const r = anchorRef.current?.getBoundingClientRect();
      if (!r) return;
      const top = r.top - EDGE_GAP_PX;
      const chrome = (cardRef.current?.offsetHeight ?? 0) - (bodyRef.current?.offsetHeight ?? 0);
      const room = window.innerHeight - top - chrome - BOTTOM_MARGIN_PX;
      const next = {
        top,
        right: window.innerWidth - r.right - EDGE_GAP_PX,
        bodyMax: Math.max(BODY_MIN_PX, Math.min(BODY_MAX_PX, room)),
      };
      // Scrolling the card's own body lands here too; skip the render when nothing moved.
      setPlace((p) =>
        p.top === next.top && p.right === next.right && p.bodyMax === next.bodyMax ? p : next
      );
    };
    position();
    window.addEventListener('resize', position);
    document.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('resize', position);
      document.removeEventListener('scroll', position, true);
    };
  }, [open, mounted, anchorRef]);

  /**
   * Esc, Done and ✕ hand focus back to what opened the card. A press outside doesn't: the
   * press is moving focus itself, and focusing the opener would scroll the page under it.
   */
  const dismiss = useCallback(() => {
    onCloseRef.current();
    if (openerRef.current?.isConnected) openerRef.current.focus();
  }, []);

  useEffect(() => {
    if (!open || !mounted) return;
    const card = cardRef.current;
    openerRef.current = document.activeElement as HTMLElement | null;
    card?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (document.querySelector('[aria-modal="true"]')) return;
      dismiss();
    };
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (card?.contains(target) || anchorRef.current?.contains(target)) return;
      onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open, mounted, anchorRef, dismiss]);

  if (!mounted) return null;

  return createPortal(
    <section
      ref={cardRef}
      aria-hidden={open ? undefined : true}
      aria-label="Filters"
      aria-modal="false"
      className="glass-popover fixed z-[35] flex w-[min(340px,calc(100vw-28px))] flex-col outline-none"
      data-open={open}
      inert={!open}
      role="dialog"
      style={{ top: place.top, right: place.right }}
      tabIndex={-1}
    >
      <div className="flex items-center justify-between px-5 pb-3 pt-[18px]">
        <h2 className="font-serif text-[20px] text-[var(--text-primary)]">Filters</h2>
        <button
          aria-label="Close filters"
          className="grid h-8 w-8 place-items-center rounded-[9px] text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          title="Close · Esc"
          type="button"
          onClick={dismiss}
        >
          <svg
            aria-hidden="true"
            fill="none"
            height="14"
            stroke="currentColor"
            strokeLinecap="round"
            strokeWidth="2"
            viewBox="0 0 24 24"
            width="14"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>

      <div ref={bodyRef} className="overflow-y-auto px-5" style={{ maxHeight: place.bodyMax }}>
        <Fragment key={opened}>{children}</Fragment>
      </div>

      <div className="flex items-center gap-3 border-t border-[var(--border)] px-5 py-3.5">
        <button
          className="text-[12px] text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:cursor-default disabled:opacity-50 disabled:hover:text-[var(--text-muted)]"
          disabled={clearDisabled}
          type="button"
          onClick={onClearAll}
        >
          Clear all
        </button>
        <button
          className="ml-auto rounded-lg border border-[var(--accent)] bg-[var(--accent)] px-3 py-1.5 text-[13px] font-medium text-white hover:opacity-90"
          type="button"
          onClick={dismiss}
        >
          Done
        </button>
      </div>
    </section>,
    document.body
  );
}

/** One block of the panel: a titled group, optionally collapsed to a one-line summary. */
export function FilterSection({
  title,
  summary,
  emptySummary,
  collapsible,
  children,
}: {
  title?: string;
  summary?: string;
  /** Muted text for the collapsed header when nothing is picked. */
  emptySummary?: string;
  collapsible?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const expanded = !collapsible || open;
  const shown = summary ?? (collapsible ? emptySummary : undefined);
  const headerClass = 'flex w-full items-center justify-between gap-3 text-left';
  const heading = (
    <>
      <span className="uppercase tracking-[0.08em]">{title}</span>
      <span className="flex min-w-0 items-center gap-2">
        {shown && (
          <span
            className={`min-w-0 truncate font-medium normal-case tracking-normal ${
              summary ? 'text-accent' : 'text-text-muted'
            }`}
          >
            {shown}
          </span>
        )}
        {collapsible && (
          <span
            aria-hidden="true"
            className={`text-[14px] leading-none transition-transform ${open ? 'rotate-90' : ''}`}
          >
            ›
          </span>
        )}
      </span>
    </>
  );

  return (
    <div className="border-t border-[var(--border)] py-4 first:border-t-0 first:pt-1">
      {title && (
        <h3
          className={`${expanded ? 'mb-3' : ''} text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted`}
        >
          {collapsible ? (
            <button
              aria-expanded={open}
              className={headerClass}
              type="button"
              onClick={() => setOpen((o) => !o)}
            >
              {heading}
            </button>
          ) : (
            <div className={headerClass}>{heading}</div>
          )}
        </h3>
      )}
      {expanded && children}
    </div>
  );
}
