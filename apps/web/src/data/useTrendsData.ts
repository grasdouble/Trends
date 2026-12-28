import { useCallback, useEffect, useRef, useState } from 'react';

import type { TrendsData } from '@grasdouble/trends_core';

const STALE_AFTER_MS = 48 * 3_600_000;
/** An installed app stays open for days: coming back to it reloads the data. */
const RELOAD_AFTER_MS = 30 * 60_000;
/** The user is waiting for the outcome of a refresh. */
const REFRESH_TIMEOUT_MS = 15_000;

export type TrendsDataState =
  | { status: 'loading' }
  /** Nothing has been collected yet. */
  | { status: 'missing' }
  | { status: 'error' }
  | { status: 'ready'; data: TrendsData; isStale: boolean };

/** `unchanged`: what is on screen is already the latest data. */
export type RefreshOutcome = 'updated' | 'unchanged' | 'failed';

async function loadTrendsData(signal?: AbortSignal): Promise<TrendsDataState> {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}data/trends.json`, { cache: 'no-cache', signal });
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

const isNewer = (data: TrendsData, current: TrendsData) =>
  Date.parse(data.generatedAt) > Date.parse(current.generatedAt);

export type UseTrendsDataResult = {
  trends: TrendsDataState;
  /** Starts over, for when there is nothing on screen. */
  reload: () => void;
  /** Looks for newer data and leaves what is on screen until there is some. */
  refresh: () => Promise<RefreshOutcome>;
  isRefreshing: boolean;
};

export function useTrendsData(): UseTrendsDataResult {
  const [trends, setTrends] = useState<TrendsDataState>({ status: 'loading' });
  const [isRefreshing, setIsRefreshing] = useState(false);
  const loadedAt = useRef(0);

  const load = useCallback(async (signal?: AbortSignal) => {
    loadedAt.current = Date.now();
    const next = await loadTrendsData(signal);
    // Neither a failure nor an outdated cache may take away what is on screen.
    setTrends((current) =>
      current.status === 'ready' && (next.status !== 'ready' || !isNewer(next.data, current.data))
        ? toReady(current.data)
        : next
    );
    return next;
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

  const refresh = async (): Promise<RefreshOutcome> => {
    setIsRefreshing(true);
    const next = await load(AbortSignal.timeout(REFRESH_TIMEOUT_MS));
    setIsRefreshing(false);
    if (next.status !== 'ready') return 'failed';
    return trends.status === 'ready' && !isNewer(next.data, trends.data) ? 'unchanged' : 'updated';
  };

  return { trends, reload, refresh, isRefreshing };
}
