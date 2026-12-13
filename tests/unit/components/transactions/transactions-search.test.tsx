import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// A URL the page can change: push/replace swap the params and re-render whoever reads them.
const nav = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const state = { params: new URLSearchParams('tab=all') };
  const go = (url: string) => {
    state.params = new URLSearchParams(url.split('?')[1] ?? '');
    listeners.forEach((l) => l());
  };
  return { listeners, state, go };
});
vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react');
  const subscribe = (l: () => void) => {
    nav.listeners.add(l);
    return () => nav.listeners.delete(l);
  };
  return {
    useSearchParams: () => useSyncExternalStore(subscribe, () => nav.state.params),
    useRouter: () => ({ push: nav.go, replace: nav.go }),
    usePathname: () => '/transactions',
  };
});
vi.mock('@/lib/cloud-sync', () => ({ triggerSync: vi.fn() }));
vi.mock('@/components/subscriptions-tab', () => ({ SubscriptionsTab: () => null }));

import TransactionsPage from '@/app/(routes)/transactions/page';
import type { Tx } from '@/components/transactions/types';

const amazon: Tx = {
  id: 't1',
  date: '2026-12-04T00:00:00.000Z',
  merchant: 'Amazon Marketplace',
  amount: -43.2,
  currency: 'USD',
  category: { id: 'c1', name: 'General Shopping' },
  account: { id: 'a1', name: 'Freedom Unlimited', currency: 'USD' },
  confidenceScore: 1,
  isTransfer: false,
  note: 'gift from amazon',
  tags: [],
};
const coffee: Tx = { ...amazon, id: 't2', merchant: 'Blue Bottle Coffee', note: null };

let txList: Tx[];
// When set, decides each transactions GET's rows and holds its response until released.
let txGate: ((url: string) => { rows: Tx[]; wait: Promise<void> }) | null;
let summary: { count: number; moneyIn: number; moneyOut: number };

const respond = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response;

beforeEach(() => {
  nav.state.params = new URLSearchParams('tab=all');
  txList = [amazon, coffee];
  txGate = null;
  summary = { count: 2, moneyIn: 0, moneyOut: 49.95 };
  global.fetch = vi.fn(async (url: string | URL | Request) => {
    const u = String(url);
    if (u === '/api/review-queue') {
      return respond({
        uncategorized: [],
        lowConfidence: [],
        highConfidence: [],
        unlinkedReturns: [],
        outliers: [],
      });
    }
    if (u === '/api/transactions' || u.startsWith('/api/transactions?')) {
      const gate = txGate?.(u);
      if (gate) await gate.wait;
      return respond({
        transactions: gate?.rows ?? txList,
        summary,
        counts: { categories: { c1: 5, c2: 2, c3: 7 }, accounts: { a1: 9 } },
      });
    }
    if (u === '/api/categories') {
      return respond({
        categories: [
          { id: 'g1', name: 'Shopping', type: 'expense', parentId: null },
          { id: 'c1', name: 'General Shopping', type: 'expense', parentId: 'g1' },
          { id: 'c2', name: 'Clothing', type: 'expense', parentId: 'g1' },
          { id: 'c3', name: 'Groceries', type: 'expense', parentId: null },
        ],
      });
    }
    if (u === '/api/accounts') {
      return respond({
        accounts: [
          { id: 'a1', name: 'Freedom Unlimited', isActive: true },
          { id: 'a2', name: 'Old Card', isActive: false },
        ],
      });
    }
    if (u === '/api/settings') return respond({ settings: { baseCurrency: 'USD' } });
    if (u === '/api/tags') return respond({ tags: [{ id: 'tg1', name: 'Trip', color: 'blue' }] });
    return respond({});
  }) as unknown as typeof fetch;
});

const searchBox = () => screen.getByRole('textbox', { name: 'Search transactions' });
const panel = () => screen.getByRole('dialog', { name: 'Filters' });
const funnel = () => screen.getByRole('button', { name: 'Filters' });
const section = (name: string) =>
  within(panel()).getByRole('button', { name: new RegExp(`^${name}`) });

async function loaded() {
  render(<TransactionsPage />);
  await screen.findByText('Blue Bottle Coffee');
}

describe('Transactions search and filters', () => {
  it('a header tick shows in the panel', async () => {
    await loaded();
    await userEvent.click(screen.getByRole('button', { name: 'Filter Account' }));
    await userEvent.click(screen.getByRole('checkbox', { name: /Freedom Unlimited/ }));
    expect(nav.state.params.getAll('account')).toEqual(['a1']);

    await userEvent.click(funnel());
    expect(section('Accounts')).toHaveTextContent('Freedom Unlimited');
    await userEvent.click(section('Accounts'));
    expect(within(panel()).getByRole('checkbox', { name: /Freedom Unlimited/ })).toHaveAttribute(
      'aria-checked',
      'true'
    );
  });

  it('a grouped category tick in the header and in the panel write the same URL', async () => {
    await loaded();
    await userEvent.click(screen.getByRole('button', { name: 'Filter Category' }));
    await userEvent.click(screen.getByRole('checkbox', { name: /^Shopping/ }));
    const fromHeader = nav.state.params.getAll('category').sort();
    expect(fromHeader).toEqual(['c1', 'c2', 'g1']);

    await userEvent.keyboard('{Escape}');
    await act(async () => nav.go('/transactions?tab=all'));
    await userEvent.click(funnel());
    await userEvent.click(section('Categories'));
    await userEvent.click(within(panel()).getByRole('checkbox', { name: /^Shopping/ }));
    expect(nav.state.params.getAll('category').sort()).toEqual(fromHeader);
  });

  it('a chip ✕ clears its list', async () => {
    nav.state.params = new URLSearchParams('tab=all&category=c3&account=a1');
    await loaded();
    const chips = screen.getByRole('list', { name: 'Active filters' });
    expect(chips).toHaveTextContent('Category Groceries');
    expect(chips).toHaveTextContent('Account Freedom Unlimited');

    await userEvent.click(within(chips).getByRole('button', { name: 'Clear Category filter' }));
    expect(nav.state.params.getAll('category')).toEqual([]);
    expect(nav.state.params.getAll('account')).toEqual(['a1']);
  });

  it('no chips row when nothing is picked', async () => {
    await loaded();
    expect(screen.queryByRole('list', { name: 'Active filters' })).toBeNull();
  });

  it('results line shows count and totals when filtered', async () => {
    nav.state.params = new URLSearchParams('tab=all&q=amazon&preset=all-time');
    summary = { count: 14, moneyOut: 1284.37, moneyIn: 24.99 };
    await loaded();
    expect(await screen.findByText('14 results · $1,284.37 out · $24.99 in')).toBeInTheDocument();
  });

  it('unfiltered shows All transactions and the count', async () => {
    await loaded();
    const title = screen.getByText('All transactions');
    expect(title.parentElement).toHaveTextContent(/^All transactions\s*2$/);
    expect(screen.queryByText(/results ·/)).toBeNull();
  });

  it('no rows offers Clear search and filters', async () => {
    nav.state.params = new URLSearchParams('tab=all&q=zzz&preset=all-time&tag=Trip');
    txList = [];
    summary = { count: 0, moneyIn: 0, moneyOut: 0 };
    render(<TransactionsPage />);
    expect(await screen.findByText('No transactions match')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Clear search and filters' }));
    expect(nav.state.params.get('q')).toBeNull();
    expect(nav.state.params.getAll('tag')).toEqual([]);
  });

  it('the Category header counts picks the way the chip does', async () => {
    nav.state.params = new URLSearchParams('tab=all&category=g1&category=c1&category=c2');
    await loaded();
    expect(screen.getByRole('list', { name: 'Active filters' })).toHaveTextContent(
      'Category Shopping'
    );
    const header = screen.getByRole('button', { name: 'Filter Category' });
    expect(header).toHaveTextContent(/^Category1$/);
    await userEvent.click(header);
    expect(screen.getByText('1 selected')).toBeInTheDocument();
  });

  it('an empty range with nothing filtered says so, without a clear button', async () => {
    txList = [];
    summary = { count: 0, moneyIn: 0, moneyOut: 0 };
    render(<TransactionsPage />);
    expect(
      await screen.findByText('No transactions found in this date range.')
    ).toBeInTheDocument();
    expect(screen.queryByText('No transactions match')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Clear search and filters' })).toBeNull();
  });

  it('/ inside the transaction drawer is left alone', async () => {
    await loaded();
    await userEvent.click(screen.getByText('Blue Bottle Coffee'));
    const drawer = await screen.findByRole('dialog', { name: /Blue Bottle Coffee/ });
    const close = within(drawer).getByRole('button', { name: 'Close' });
    close.focus();
    await userEvent.keyboard('/');
    expect(searchBox()).not.toHaveFocus();
    expect(close).toHaveFocus();
  });

  it('/ focuses the search box', async () => {
    await loaded();
    await userEvent.keyboard('/');
    expect(searchBox()).toHaveFocus();
    expect(searchBox()).toHaveValue('');
  });

  it('/ inside an input types normally', async () => {
    await loaded();
    await userEvent.click(screen.getByRole('button', { name: 'Filter Category' }));
    const find = screen.getByRole('searchbox', { name: 'Search categories' });
    await userEvent.type(find, '/');
    expect(find).toHaveValue('/');
    expect(searchBox()).not.toHaveFocus();
  });

  it('Esc in the box clears the search', async () => {
    nav.state.params = new URLSearchParams('tab=all&q=amazon&preset=all-time');
    await loaded();
    expect(searchBox()).toHaveValue('amazon');
    await userEvent.click(searchBox());
    await userEvent.keyboard('{Escape}');
    expect(searchBox()).toHaveValue('');
    expect(nav.state.params.get('q')).toBeNull();
  });

  it('highlights the match in merchant and note', async () => {
    nav.state.params = new URLSearchParams('tab=all&q=amazon&preset=all-time');
    txList = [amazon];
    render(<TransactionsPage />);
    await screen.findByText('Marketplace', { exact: false });
    const marks = [...document.querySelectorAll('table mark')].map((m) => m.textContent);
    expect(marks).toEqual(['Amazon', 'amazon']);
  });

  it('Review and Subscriptions have no bar', async () => {
    for (const tab of ['review', 'subscriptions']) {
      nav.state.params = new URLSearchParams(`tab=${tab}`);
      const { unmount } = render(<TransactionsPage />);
      await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/tags'));
      expect(screen.queryByRole('textbox', { name: 'Search transactions' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Filters' })).toBeNull();
      unmount();
    }
  });

  it('a slower earlier search never replaces the latest results', async () => {
    await loaded();
    const releases: Record<string, () => void> = {};
    txGate = (url) => {
      const q = new URLSearchParams(url.split('?')[1]).get('q') ?? '';
      return {
        rows: q === 'a' ? [coffee] : [amazon],
        wait: new Promise<void>((r) => (releases[q] = r)),
      };
    };
    await act(async () => nav.go('/transactions?tab=all&q=a&preset=all-time'));
    await act(async () => nav.go('/transactions?tab=all&q=amazon&preset=all-time'));
    await act(async () => releases.amazon());
    await act(async () => releases.a());
    const table = screen.getByRole('table');
    expect(within(table).getByText('Marketplace', { exact: false })).toBeInTheDocument();
    expect(within(table).queryByText('Blue Bottle Coffee')).toBeNull();
  });

  it('a search refetches only the transactions', async () => {
    await loaded();
    const calls = () => vi.mocked(global.fetch).mock.calls.map(([u]) => String(u));
    const before = calls().length;
    await act(async () => nav.go('/transactions?tab=all&q=amazon&preset=all-time'));
    await waitFor(() => expect(calls().length).toBeGreaterThan(before));
    expect(
      calls()
        .slice(before)
        .every((u) => u.startsWith('/api/transactions?'))
    ).toBe(true);
  });
});
