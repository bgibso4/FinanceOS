import { useEffect, useState } from 'react';
import type { SymbolMatch } from '@/lib/prices/types';
import { errorText, sendJson } from './editor-kit';

const SEARCH_DELAY_MS = 300;

/** Debounced ticker search; an empty query has no results. */
export function useSymbolSearch(query: string): { results: SymbolMatch[]; error: string | null } {
  const [results, setResults] = useState<SymbolMatch[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults([]);
      return;
    }
    const timer = setTimeout(() => {
      sendJson<{ results: SymbolMatch[] }>(
        `/api/investments/securities/search?q=${encodeURIComponent(q)}`,
        'GET'
      )
        .then((data) => {
          setError(null);
          setResults(data.results);
        })
        .catch((err) => setError(errorText(err)));
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query]);

  return { results, error };
}
