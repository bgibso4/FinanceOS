import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

let search = '';
const push = vi.fn();
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(search),
  useRouter: () => ({ push }),
  usePathname: () => '/transactions',
}));

import { FilterRibbon } from '@/components/filter-ribbon';

/** The chip drawn as selected. */
const selectedChip = () =>
  screen.getAllByRole('button').find((b) => b.className.includes('bg-[var(--text-primary)]'))
    ?.textContent;

describe('FilterRibbon', () => {
  beforeEach(() => {
    search = '';
    push.mockClear();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ json: async () => ({ accounts: [], tags: [] }) }))
    );
  });

  it('selects the range the API falls back to when the URL names none', () => {
    render(<FilterRibbon />);
    expect(selectedChip()).toBe('Last 3 Months');
  });

  it("selects a page's own default when it gives one", () => {
    render(<FilterRibbon defaultPreset="last-12-months" />);
    expect(selectedChip()).toBe('Last 12 Months');
  });

  it('selects the range the URL names', () => {
    search = 'preset=ytd';
    render(<FilterRibbon />);
    expect(selectedChip()).toBe('Year to Date');
  });

  it('offers All Time', () => {
    render(<FilterRibbon />);
    fireEvent.click(screen.getByRole('button', { name: 'All Time' }));
    expect(push).toHaveBeenCalledWith('/transactions?preset=all-time');
  });
});
