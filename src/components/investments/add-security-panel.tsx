'use client';

import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type { SecurityListItem } from '@/lib/investments/security-list';
import { ERROR, HINT, errorText, sendJson } from './editor-kit';
import { useSymbolSearch } from './use-symbol-search';

const RESULT_ROW =
  'grid grid-cols-[72px_minmax(0,1fr)_90px] items-center gap-3 border-t border-[var(--border)] px-3 py-2 text-[12.5px] first:border-t-0 sm:grid-cols-[90px_minmax(0,1fr)_90px_72px]';

/** Search for a ticker and add it to the securities list, whether or not anything holds it. */
export function AddSecurityPanel({
  listed,
  onAdded,
  onShow,
  onClose,
}: {
  listed: SecurityListItem[];
  onAdded: (id: string) => void;
  onShow: (id: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const addingRef = useRef(false);
  const { results, error: searchError } = useSymbolSearch(query);

  const add = async (symbol: string) => {
    if (addingRef.current) return;
    addingRef.current = true;
    setAdding(true);
    setAddError(null);
    try {
      const { security } = await sendJson<{ security: { id: string } }>(
        '/api/investments/securities',
        'POST',
        { symbol, add: true }
      );
      onAdded(security.id);
    } catch (err) {
      setAddError(errorText(err));
    } finally {
      addingRef.current = false;
      setAdding(false);
    }
  };

  const error = addError ?? searchError;
  return (
    <Card className="px-[18px] py-4">
      <div className="flex items-center gap-2.5">
        <Input
          autoFocus
          aria-label="Search for a security to add"
          className="h-9 max-w-[420px] flex-1 font-mono"
          placeholder="Ticker or fund name, e.g. VXUS"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Button
          className="h-7 px-2.5 py-0 text-xs"
          type="button"
          variant="outline"
          onClick={onClose}
        >
          Cancel
        </Button>
      </div>
      {results.length > 0 && (
        <div className="mt-2.5 max-w-[620px] overflow-hidden rounded-[9px] border border-[var(--border)]">
          {results.map((m) => {
            const inList = listed.find((s) => s.priceSymbol === m.symbol.toUpperCase());
            const exchange = [m.exchange, m.type].filter(Boolean).join(' · ');
            const cells = (
              <>
                <span className="font-mono">{m.symbol}</span>
                <span className="truncate text-[var(--text-secondary)]">{m.name}</span>
                <span className="hidden text-[11.5px] text-[var(--text-muted)] sm:block">
                  {exchange}
                </span>
              </>
            );
            return inList ? (
              <button
                key={m.symbol}
                className={`${RESULT_ROW} w-full text-left hover:bg-[var(--bg-elevated)]`}
                type="button"
                onClick={() => onShow(inList.id)}
              >
                {cells}
                <span className="text-right text-[11px] text-[var(--text-muted)]">
                  In your list
                </span>
              </button>
            ) : (
              <div key={m.symbol} className={`${RESULT_ROW} hover:bg-[var(--bg-elevated)]`}>
                {cells}
                <span className="text-right">
                  <Button
                    aria-label={`Add ${m.symbol}`}
                    className="h-7 px-2.5 py-0 text-xs"
                    disabled={adding}
                    type="button"
                    variant="accent"
                    onClick={() => void add(m.symbol)}
                  >
                    Add
                  </Button>
                </span>
              </div>
            );
          })}
        </div>
      )}
      {error && (
        <p className={ERROR} role="alert">
          {error}
        </p>
      )}
      <p className={HINT}>
        Checked against a live quote before it’s added, then priced from market data like your other
        funds. A security already in your list jumps to its row.
      </p>
    </Card>
  );
}
