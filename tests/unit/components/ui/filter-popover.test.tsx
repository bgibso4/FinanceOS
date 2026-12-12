import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRef, type RefObject } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FilterPopover } from '@/components/ui/filter-popover';

function setup(props: { open?: boolean; clearDisabled?: boolean } = {}) {
  const onClose = vi.fn();
  const onClearAll = vi.fn();
  const anchorRef = createRef<HTMLButtonElement>();
  const ui = (open: boolean) => (
    <>
      <button ref={anchorRef} type="button">
        Opener
      </button>
      <p>Page</p>
      <FilterPopover
        anchorRef={anchorRef as RefObject<HTMLElement>}
        clearDisabled={props.clearDisabled ?? false}
        open={open}
        onClearAll={onClearAll}
        onClose={onClose}
      >
        <p>Body</p>
      </FilterPopover>
    </>
  );
  const view = render(ui(props.open ?? true));
  return { onClose, onClearAll, anchorRef, view, ui };
}

describe('FilterPopover', () => {
  it('Esc closes and returns focus to the opener', async () => {
    const { onClose, anchorRef, view, ui } = setup({ open: false });
    anchorRef.current!.focus();
    view.rerender(ui(true));
    expect(screen.getByRole('dialog')).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(anchorRef.current).toHaveFocus();
  });

  it('a press outside closes; a press on the anchor does not', () => {
    const { onClose, anchorRef } = setup();
    fireEvent.pointerDown(anchorRef.current!);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(screen.getByText('Body'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(screen.getByText('Page'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Done closes', async () => {
    const { onClose } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('is inert while closed', () => {
    setup({ open: false });
    expect(screen.getByRole('dialog', { hidden: true })).toHaveAttribute('inert');
  });

  it('Clear all is disabled when clearDisabled', async () => {
    const { onClearAll } = setup({ clearDisabled: true });
    const clear = screen.getByRole('button', { name: 'Clear all' });
    expect(clear).toBeDisabled();
    await userEvent.click(clear);
    expect(onClearAll).not.toHaveBeenCalled();
  });

  describe('placement', () => {
    const innerHeight = window.innerHeight;
    let anchorTop = 140;
    beforeEach(() => {
      anchorTop = 140;
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
        () => ({ top: anchorTop, right: 900, bottom: anchorTop + 32, left: 868 }) as DOMRect
      );
    });
    afterEach(() => {
      vi.restoreAllMocks();
      window.innerHeight = innerHeight;
    });
    const body = () => screen.getByText('Body').parentElement!;
    const card = () => screen.getByRole('dialog', { name: 'Filters' });

    it('caps the body to the room left below the card top, and recomputes on resize', () => {
      window.innerHeight = 600;
      setup();
      // top = 140 - 6; room = 600 - 134 - 14 margin (header and footer measure 0 in jsdom)
      expect(body().style.maxHeight).toBe('452px');
      act(() => {
        window.innerHeight = 1200;
        window.dispatchEvent(new Event('resize'));
      });
      expect(body().style.maxHeight).toBe('470px');
    });

    it('follows its anchor when the page scrolls', () => {
      setup();
      expect(card().style.top).toBe('134px');
      act(() => {
        anchorTop = 40;
        document.dispatchEvent(new Event('scroll'));
      });
      expect(card().style.top).toBe('34px');
    });
  });
});
