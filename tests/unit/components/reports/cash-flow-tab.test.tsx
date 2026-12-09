import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { resetNavigation, router } from '../../../helpers/navigation';
import { CashFlowTab } from '@/components/reports/cash-flow-tab';
import type { CashFlowMonth, CashFlowResponse } from '@/lib/cash-flow';
import { addMonths } from '@/lib/months';
import { monthAnalyticsHref } from '@/lib/analytics-query';

vi.mock('next/navigation', () => import('../../../helpers/navigation'));

type Server = {
  minYear: number | null;
  targetPct: number | null;
  /** Months that differ from the default 8,000 in / 6,400 out (20%). */
  overrides: Record<string, Partial<CashFlowMonth>>;
};

let server: Server;
let patches: unknown[];
/** Set to make the settings PATCH fail: a status, or 'network' to reject. */
let settingsFailure: number | 'network' | null;
let today: string;

/** The route's shape: Feb two years back through Dec, data from minYear up to today's month. */
function respond(year: number): CashFlowResponse {
  const months: CashFlowMonth[] = [];
  const now = today.slice(0, 7);
  for (let m = `${year - 2}-02`; m <= `${year}-12`; m = addMonths(m, 1)) {
    const has = server.minYear !== null && m >= `${server.minYear}-01` && m <= now;
    months.push({
      month: m,
      income: has ? 8000 : 0,
      incomeOutside: 0,
      spending: has ? 6400 : 0,
      spendingOutside: 0,
      source: has ? 'transactions' : 'none',
      ...(has ? server.overrides[m] : {}),
    });
  }
  return { year, minYear: server.minYear, targetPct: server.targetPct, months };
}

function stub() {
  global.fetch = vi.fn(async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    if (u.startsWith('/api/reports/cash-flow')) {
      const year = Number(new URL(u, 'http://x').searchParams.get('year'));
      return new Response(JSON.stringify(respond(year)));
    }
    if (u === '/api/settings' && init?.method === 'PATCH') {
      patches.push(JSON.parse(String(init.body)));
      if (settingsFailure === 'network') throw new TypeError('Failed to fetch');
      return new Response('{}', { status: settingsFailure ?? 200 });
    }
    throw new Error(`unexpected fetch ${init?.method ?? 'GET'} ${u}`);
  }) as unknown as typeof fetch;
}

const fetchedYears = () =>
  vi
    .mocked(global.fetch)
    .mock.calls.map(([u]) => String(u))
    .filter((u) => u.startsWith('/api/reports/cash-flow'))
    .map((u) => new URL(u, 'http://x').searchParams.get('year'));

function setNow(d: Date) {
  vi.setSystemTime(d);
  today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  setNow(new Date(2026, 11, 8, 12, 0));
  server = { minYear: 2025, targetPct: 30, overrides: {} };
  patches = [];
  settingsFailure = null;
  stub();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function renderTab(search = 'tab=cash-flow', onBackfill = vi.fn()) {
  resetNavigation(search);
  render(<CashFlowTab reloadKey={0} onBackfill={onBackfill} />);
  return onBackfill;
}

const prev = () => screen.getByRole('button', { name: 'Previous period' });
const next = () => screen.getByRole('button', { name: 'Next period' });
const yearLabel = (y: number) => screen.findByRole('button', { name: String(y) });
/** The strip's four cells, found by their labels. */
const cell = (label: string) => screen.getByText(label).parentElement as HTMLElement;

/** 2026 YTD: $97,963 in, $109,565 out (−11.8%), all in January; Feb–Nov 0/0. */
function spec2026() {
  server.overrides['2026-01'] = { income: 97963, spending: 109565 };
  for (let i = 2; i <= 11; i++) {
    server.overrides[`2026-${String(i).padStart(2, '0')}`] = { income: 0, spending: 0 };
  }
}

describe('CashFlowTab', () => {
  it('stepperBounds', async () => {
    renderTab('tab=cash-flow&year=2025');
    await yearLabel(2025);
    expect(prev()).toBeDisabled();
    expect(next()).toBeEnabled();

    await userEvent.click(next());
    expect(router.replace).toHaveBeenLastCalledWith(expect.stringContaining('year=2026'));
    await yearLabel(2026);
    expect(next()).toBeDisabled();
    expect(prev()).toBeEnabled();
  });

  it('yearListNewestFirst', async () => {
    server.minYear = 2024;
    renderTab();
    await userEvent.click(await yearLabel(2026));
    // 2026 is also the stepper's label; 2025 before 2024 shows the order.
    const years = ['2025', '2024'].map((y) => screen.getByRole('button', { name: y }));
    expect(years[0].compareDocumentPosition(years[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );
    await userEvent.click(screen.getByRole('button', { name: '2024' }));
    expect(router.replace).toHaveBeenLastCalledWith(expect.stringContaining('year=2024'));
  });

  it('urlYearIsClamped', async () => {
    renderTab('tab=cash-flow&year=2031');
    await yearLabel(2026);
    expect(fetchedYears()).not.toContain('2031');
    cleanup();

    renderTab('tab=cash-flow&year=1999');
    await yearLabel(2025);
    expect(fetchedYears()).not.toContain('1999');
  });

  it('stripCopyAndValues', async () => {
    spec2026();
    renderTab();
    await waitFor(() => expect(cell('Savings rate · YTD')).toHaveTextContent('−11.8%'));

    for (const label of [
      'Savings rate · YTD',
      'Saved · YTD',
      'Savings rate · 2025',
      'Rolling 12 months',
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }

    const rate = cell('Savings rate · YTD');
    expect(rate).toHaveTextContent('↓ 41.8 pts below target');
    expect(rate).toHaveTextContent('Jan–Nov · target 30%');
    expect(within(rate).getByTestId('target-track')).toBeInTheDocument();

    const saved = cell('Saved · YTD');
    expect(saved).toHaveTextContent('−$11,602');
    expect(saved).toHaveTextContent('↓ $40,991 short of target');
    expect(saved).toHaveTextContent('$97,963 in · $109,565 out');

    const last = cell('Savings rate · 2025');
    expect(last).toHaveTextContent('20.0%');
    expect(last).toHaveTextContent('↓ 31.8 pts this year');
    expect(last).toHaveTextContent('Same months, Jan–Nov 2025');
  });

  it('rollingCardUsesLastFinishedMonth', async () => {
    server.minYear = 2024;
    server.overrides['2025-11'] = { income: 8000, spending: 8000 }; // a year earlier is lower
    renderTab();
    await yearLabel(2026);
    const rolling = cell('Rolling 12 months');
    await waitFor(() => expect(rolling).toHaveTextContent('20.0%'));
    expect(rolling).toHaveTextContent('Dec 2025 – Nov 2026');
    expect(rolling).toHaveTextContent(/↑ 1\.7 pts vs a year earlier/);
  });

  it('rollingCardNeedsTwelveMonths', async () => {
    server.minYear = 2026;
    renderTab();
    await yearLabel(2026);
    const rolling = cell('Rolling 12 months');
    await waitFor(() => expect(rolling).toHaveTextContent('Needs 12 months of history'));
    expect(rolling).toHaveTextContent('—');
    expect(rolling).not.toHaveTextContent('vs a year earlier');
  });

  it('noTargetShowsSetATarget', async () => {
    server.targetPct = null;
    renderTab();
    await screen.findByRole('button', { name: /Set a target/ });
    await waitFor(() => expect(cell('Savings rate · YTD')).toHaveTextContent('20.0%'));
    expect(screen.queryByTestId('target-track')).toBeNull();
    expect(cell('Savings rate · YTD')).not.toHaveTextContent('target');
    expect(cell('Saved · YTD')).not.toHaveTextContent('target');
  });

  it('clearingTargetSavesNull', async () => {
    renderTab();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: /30%/ }));
    await user.clear(screen.getByRole('spinbutton'));
    await user.keyboard('{Enter}');
    await waitFor(() => expect(patches).toEqual([{ savingsTargetPct: null }]));
    await screen.findByRole('button', { name: /Set a target/ });

    await user.click(screen.getByRole('button', { name: /Set a target/ }));
    await user.type(screen.getByRole('spinbutton'), '25');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(patches).toHaveLength(2));
    expect(patches[1]).toEqual({ savingsTargetPct: 25 });
    await screen.findByRole('button', { name: /25%/ });

    await user.click(screen.getByRole('button', { name: /25%/ }));
    await user.clear(screen.getByRole('spinbutton'));
    await user.type(screen.getByRole('spinbutton'), '40');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('spinbutton')).toBeNull();
    expect(patches).toHaveLength(2);
  });

  it('targetRoundsAndRejectsOutOfRange', async () => {
    renderTab();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: /30%/ }));
    await user.clear(screen.getByRole('spinbutton'));
    await user.type(screen.getByRole('spinbutton'), '150');
    await user.keyboard('{Enter}');
    expect(screen.getByRole('spinbutton')).toHaveAttribute('aria-invalid', 'true');
    expect(patches).toHaveLength(0);

    await user.clear(screen.getByRole('spinbutton'));
    await user.type(screen.getByRole('spinbutton'), '24.6');
    await user.tab(); // blur saves
    await waitFor(() => expect(patches).toEqual([{ savingsTargetPct: 25 }]));
  });

  it.each([500, 'network'] as const)('targetSaveFailureStaysEditable (%s)', async (failure) => {
    settingsFailure = failure;
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderTab();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: /30%/ }));
    await user.clear(screen.getByRole('spinbutton'));
    await user.type(screen.getByRole('spinbutton'), '40');
    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(screen.getByRole('spinbutton')).toHaveAttribute('aria-invalid', 'true')
    );
    expect(error).toHaveBeenCalled();

    // Still editable: a retry that succeeds saves and closes.
    settingsFailure = null;
    await user.keyboard('{Enter}');
    await screen.findByRole('button', { name: /40%/ });
    expect(patches).toEqual([{ savingsTargetPct: 40 }, { savingsTargetPct: 40 }]);
    error.mockRestore();
  });

  it('gapYearNoComparison', async () => {
    server.minYear = 2024;
    for (let i = 1; i <= 12; i++) {
      server.overrides[`2025-${String(i).padStart(2, '0')}`] = {
        income: 0,
        spending: 0,
        source: 'none',
      };
    }
    renderTab();
    await yearLabel(2026);
    const last = cell('Savings rate · 2025');
    await waitFor(() => expect(last).toHaveTextContent('No 2025 data'));
    expect(last).toHaveTextContent('—');
    expect(screen.queryByRole('row', { name: /2025 rate/ })).toBeNull();
    expect(within(screen.getByTestId('cash-flow-legend')).queryByText('2025')).toBeNull();
  });

  it('firstYearNoComparison', async () => {
    renderTab('tab=cash-flow&year=2025');
    await yearLabel(2025);
    const last = cell('Savings rate · 2024');
    await waitFor(() => expect(last).toHaveTextContent('No 2024 data'));
    expect(last).toHaveTextContent('—');
  });

  it('januaryShowsYearStartsAfterJanuary', async () => {
    setNow(new Date(2026, 0, 10, 12, 0));
    renderTab();
    await yearLabel(2026);
    await screen.findByText('Year starts after January');
    expect(cell('Savings rate · YTD')).toHaveTextContent('—');
    expect(screen.getByText('in progress')).toBeInTheDocument();
  });

  it('pastYearSaysFullYear', async () => {
    renderTab('tab=cash-flow&year=2025');
    await yearLabel(2025);
    expect(await screen.findByText('Savings rate · Full year')).toBeInTheDocument();
    expect(screen.getByText('Saved · Full year')).toBeInTheDocument();
    expect(cell('Savings rate · Full year')).toHaveTextContent('Jan–Dec · target 30%');
    expect(screen.queryByText('in progress')).toBeNull();
  });

  it('monthHeadersOpenAnalytics', async () => {
    renderTab();
    await yearLabel(2026);
    const link = await screen.findByRole('link', { name: /Mar/ });
    expect(link).toHaveAttribute('href', monthAnalyticsHref('2026-03', today));
  });

  it('emptyStatePointsToBackfill', async () => {
    server.minYear = null;
    const onBackfill = renderTab();
    await screen.findByText('No cash flow yet');
    await userEvent.click(screen.getByRole('button', { name: 'Backfill historical' }));
    expect(onBackfill).toHaveBeenCalledOnce();
    expect(screen.queryByText('Savings rate · YTD')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Previous period' })).toBeNull();
  });
});
