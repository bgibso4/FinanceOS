import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

let search = '';
const push = vi.fn();
const replace = vi.fn();
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(search),
  useRouter: () => ({ push, replace }),
  usePathname: () => '/transactions',
}));

import { useTransactionQuery } from '@/components/transactions/use-transaction-query';

const lastUrl = (spy: typeof push) => {
  const [url] = spy.mock.calls.at(-1) as [string];
  const [path, qs = ''] = url.split('?');
  return { path, params: new URLSearchParams(qs) };
};

describe('useTransactionQuery', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    search = '';
    push.mockClear();
    replace.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  it('opens on the last 12 months when the URL names no range', () => {
    const { result } = renderHook(() => useTransactionQuery());
    expect(result.current.query.preset).toBe('last-12-months');
    expect(result.current.apiParams.get('preset')).toBe('last-12-months');
  });

  it('typing switches to All Time after the pause', () => {
    search = 'preset=ytd&tab=x';
    const { result } = renderHook(() => useTransactionQuery());
    act(() => result.current.setSearchText('  coffee '));
    expect(result.current.searchText).toBe('  coffee ');
    act(() => {
      vi.advanceTimersByTime(300);
    });
    const { params } = lastUrl(replace);
    expect(params.get('q')).toBe('coffee');
    expect(params.get('preset')).toBe('all-time');
    expect(params.get('tab')).toBe('x');
    expect(push).not.toHaveBeenCalled();
  });

  it('no URL write before 300ms', () => {
    const { result } = renderHook(() => useTransactionQuery());
    act(() => result.current.setSearchText('cof'));
    act(() => {
      vi.advanceTimersByTime(299);
    });
    expect(replace).not.toHaveBeenCalled();
  });

  it('clearing returns to the remembered chip', () => {
    search = 'preset=ytd';
    const { result, rerender } = renderHook(() => useTransactionQuery());
    act(() => result.current.setSearchText('coffee'));
    act(() => {
      vi.advanceTimersByTime(300);
    });
    search = lastUrl(replace).params.toString();
    rerender();
    act(() => result.current.clearSearch());
    const { params } = lastUrl(push);
    expect(params.get('preset')).toBe('ytd');
    expect(params.has('q')).toBe(false);
    expect(result.current.searchText).toBe('');
  });

  it('clearing returns to a Custom range with its dates', () => {
    search = 'preset=custom&startDate=2026-01-05&endDate=2026-02-10';
    const { result, rerender } = renderHook(() => useTransactionQuery());
    act(() => result.current.setSearchText('coffee'));
    act(() => {
      vi.advanceTimersByTime(300);
    });
    const searching = lastUrl(replace).params;
    expect(searching.has('startDate')).toBe(false);
    search = searching.toString();
    rerender();
    act(() => result.current.clearSearch());
    const { params } = lastUrl(push);
    expect(params.get('preset')).toBe('custom');
    expect(params.get('startDate')).toBe('2026-01-05');
    expect(params.get('endDate')).toBe('2026-02-10');
  });

  it('falls back to the default chip when nothing is remembered', () => {
    search = 'q=coffee&preset=all-time';
    const { result } = renderHook(() => useTransactionQuery());
    act(() => result.current.clearSearch());
    const { params } = lastUrl(push);
    expect(params.get('preset')).toBe('last-12-months');
    expect(params.has('startDate')).toBe(false);
  });

  it('spaces only is no search', () => {
    search = 'preset=ytd';
    const { result } = renderHook(() => useTransactionQuery());
    act(() => result.current.setSearchText('   '));
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(replace).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it('a chip picked mid-search becomes the return chip', () => {
    search = 'q=coffee&preset=all-time';
    const { result } = renderHook(() => useTransactionQuery());
    act(() => result.current.pickPreset('last-month'));
    expect(lastUrl(push).params.get('preset')).toBe('last-month');
    search = lastUrl(push).params.toString();
    const { result: again } = renderHook(() => useTransactionQuery());
    expect(again.current.query.preset).toBe('last-month');
    act(() => result.current.clearSearch());
    expect(lastUrl(push).params.get('preset')).toBe('last-month');
    expect(lastUrl(push).params.has('q')).toBe(false);
  });

  it('list picks push once and keep tab', () => {
    search = 'tab=x&category=old&account=a1';
    const { result } = renderHook(() => useTransactionQuery());
    act(() => result.current.setList('categories', ['c1', 'c2']));
    expect(push).toHaveBeenCalledTimes(1);
    const { params } = lastUrl(push);
    expect(params.getAll('category')).toEqual(['c1', 'c2']);
    expect(params.getAll('account')).toEqual(['a1']);
    expect(params.get('tab')).toBe('x');
  });

  it('clearAll clears search and lists in one push, keeping tab', () => {
    search = 'tab=x&q=coffee&preset=all-time&category=c&account=a&tag=t';
    const { result } = renderHook(() => useTransactionQuery());
    act(() => result.current.clearAll());
    expect(push).toHaveBeenCalledTimes(1);
    const { params } = lastUrl(push);
    expect(params.get('tab')).toBe('x');
    ['q', 'category', 'account', 'tag'].forEach((k) => expect(params.has(k)).toBe(false));
  });

  it('follows the URL when q changes from outside', () => {
    search = 'q=coffee&preset=all-time';
    const { result, rerender } = renderHook(() => useTransactionQuery());
    expect(result.current.searchText).toBe('coffee');
    search = 'preset=all-time';
    rerender();
    expect(result.current.searchText).toBe('');
  });

  it('cancels the pending write on unmount', () => {
    const { result, unmount } = renderHook(() => useTransactionQuery());
    act(() => result.current.setSearchText('cof'));
    unmount();
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(replace).not.toHaveBeenCalled();
  });

  it('apiParams carries q, preset and lists', () => {
    search = 'q=coffee&preset=ytd&category=c1&account=a1&tag=t1&tab=x';
    const { result } = renderHook(() => useTransactionQuery());
    const p = result.current.apiParams;
    expect(p.get('q')).toBe('coffee');
    expect(p.get('preset')).toBe('ytd');
    expect(p.getAll('category')).toEqual(['c1']);
    expect(p.getAll('account')).toEqual(['a1']);
    expect(p.getAll('tag')).toEqual(['t1']);
    expect(p.has('tab')).toBe(false);
  });

  it('clearing a pending search leaves the range and history alone', () => {
    search = 'preset=ytd';
    const { result } = renderHook(() => useTransactionQuery());
    act(() => result.current.setSearchText('c'));
    act(() => result.current.clearSearch());
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(push).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    expect(result.current.searchText).toBe('');
  });

  it('a second keystroke restarts the 300ms timer', () => {
    const { result } = renderHook(() => useTransactionQuery());
    act(() => result.current.setSearchText('c'));
    act(() => {
      vi.advanceTimersByTime(200);
    });
    act(() => result.current.setSearchText('co'));
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(replace).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(replace).toHaveBeenCalledTimes(1);
    expect(lastUrl(replace).params.get('q')).toBe('co');
  });

  it('emptying the box by typing restores the remembered range', () => {
    search = 'preset=ytd';
    const { result, rerender } = renderHook(() => useTransactionQuery());
    act(() => result.current.setSearchText('coffee'));
    act(() => {
      vi.advanceTimersByTime(300);
    });
    search = lastUrl(replace).params.toString();
    rerender();
    act(() => result.current.setSearchText(''));
    act(() => {
      vi.advanceTimersByTime(300);
    });
    const { params } = lastUrl(replace);
    expect(params.has('q')).toBe(false);
    expect(params.get('preset')).toBe('ytd');
  });

  it('the remembered range survives refining the query', () => {
    search = 'preset=ytd';
    const { result, rerender } = renderHook(() => useTransactionQuery());
    act(() => result.current.setSearchText('coffee'));
    act(() => {
      vi.advanceTimersByTime(300);
    });
    search = lastUrl(replace).params.toString();
    rerender();
    act(() => result.current.setSearchText('tea'));
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(lastUrl(replace).params.get('q')).toBe('tea');
    expect(lastUrl(replace).params.get('preset')).toBe('all-time');
    search = lastUrl(replace).params.toString();
    rerender();
    act(() => result.current.clearSearch());
    expect(lastUrl(push).params.get('preset')).toBe('ytd');
  });
  it('pressing Custom again keeps its dates', () => {
    search = 'preset=custom&startDate=2026-01-05&endDate=2026-02-10';
    const { result } = renderHook(() => useTransactionQuery());
    act(() => result.current.pickPreset('custom'));
    const { params } = lastUrl(push);
    expect(params.get('preset')).toBe('custom');
    expect(params.get('startDate')).toBe('2026-01-05');
    expect(params.get('endDate')).toBe('2026-02-10');
  });

  it('a chip picked while the search is still pending wins over All Time', () => {
    search = 'preset=ytd';
    const { result, rerender } = renderHook(() => useTransactionQuery());
    act(() => result.current.setSearchText('coffee'));
    act(() => result.current.pickPreset('last-month'));
    search = lastUrl(push).params.toString();
    rerender();
    act(() => {
      vi.advanceTimersByTime(300);
    });
    const searching = lastUrl(replace).params;
    expect(searching.get('q')).toBe('coffee');
    expect(searching.get('preset')).toBe('last-month');
    search = searching.toString();
    rerender();
    act(() => result.current.clearSearch());
    expect(lastUrl(push).params.get('preset')).toBe('last-month');
  });

  it('a chip picked during a pending search that is then dropped is not kept for the next search', () => {
    search = 'preset=ytd';
    const { result, rerender } = renderHook(() => useTransactionQuery());
    act(() => result.current.setSearchText('c'));
    act(() => result.current.pickPreset('last-month'));
    search = lastUrl(push).params.toString();
    rerender();
    act(() => result.current.clearSearch());
    act(() => result.current.setSearchText('coffee'));
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(lastUrl(replace).params.get('preset')).toBe('all-time');
  });
});
