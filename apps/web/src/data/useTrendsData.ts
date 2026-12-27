import { useCallback, useEffect, useRef, useState } from 'react';

import type { TrendsData } from '@grasdouble/trends_core';

const STALE_AFTER_MS = 48 * 3_600_000;
/** An installed app stays open for days: coming back to it reloads the data. */
const RELOAD_AFTER_MS = 30 * 60_000;

export type TrendsDataState =
  | { status: 'loading' }
  /** Nothing has been collected yet. */
  | { status: 'missing' }
  | { status: 'error' }
  | { status: 'ready'; data: TrendsData; isStale: boolean };

async function loadTrendsData(): Promise<TrendsDataState> {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}data/trends.json`, { cache: 'no-cache' });
    if (response.status === 404) return { status: 'missing' };
    if (!response.ok) return { status: 'error' };
    return toReady((await response.json()) as TrendsData);
  } catch {
    return { status: 'error' };
  }
}

function toReady(data: TrendsData): TrendsDataState {
  return { status: 'ready', data, isStale: Date.now() - Date.parse(data.generatedAt) > STALE_AFTER_MS };
}

export function useTrendsData(): { trends: TrendsDataState; reload: () => void } {
  const [trends, setTrends] = useState<TrendsDataState>({ status: 'loading' });
  const loadedAt = useRef(0);

  const load = useCallback(async () => {
    loadedAt.current = Date.now();
    const next = await loadTrendsData();
    // A failed reload must not take away what is on screen.
    setTrends((current) => (current.status === 'ready' && next.status !== 'ready' ? toReady(current.data) : next));
  }, []);

  useEffect(() => {
    const loadWhenDue = () => {
      if (document.visibilityState === 'visible' && Date.now() - loadedAt.current > RELOAD_AFTER_MS) void load();
    };
    loadWhenDue();
    document.addEventListener('visibilitychange', loadWhenDue);
    return () => document.removeEventListener('visibilitychange', loadWhenDue);
  }, [load]);

  const reload = useCallback(() => {
    setTrends({ status: 'loading' });
    void load();
  }, [load]);

  return { trends, reload };
}
