import { describe, it, expect, vi } from 'vitest';
import { createRef, type RefObject } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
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
});
