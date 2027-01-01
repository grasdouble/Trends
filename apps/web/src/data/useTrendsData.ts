import { useCallback, useEffect, useRef, useState } from 'react';

import type { DayIndex, TrendsData } from '@grasdouble/trends_core';

import { fetchDayIndex, fetchLatest } from './fetch-data.ts';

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

function toReady(data: TrendsData): TrendsDataState {
  return { status: 'ready', data, isStale: Date.now() - Date.parse(data.generatedAt) > STALE_AFTER_MS };
}

/** The complete data keeps the date of the partial one that it replaces. */
const isNewer = (data: TrendsData, current: TrendsData) =>
  Date.parse(data.generatedAt) > Date.parse(current.generatedAt) ||
  (data.generatedAt === current.generatedAt && !data.isPartial && current.isPartial === true);

export type UseTrendsDataResult = {
  trends: TrendsDataState;
  /** Days whose ranking is published; empty without history, null until it is known. */
  dayIndex: DayIndex | null;
  /** Starts over, for when there is nothing on screen. */
  reload: () => void;
  /** Looks for newer data and days, and leaves what is on screen until there is some. */
  refresh: () => Promise<RefreshOutcome>;
  isRefreshing: boolean;
};

export function useTrendsData(): UseTrendsDataResult {
  const [trends, setTrends] = useState<TrendsDataState>({ status: 'loading' });
  const [dayIndex, setDayIndex] = useState<DayIndex | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const loadedAt = useRef(0);

  const load = useCallback(async (signal?: AbortSignal) => {
    loadedAt.current = Date.now();
    // On its own: the history may neither delay nor break the latest data.
    const indexLoaded = fetchDayIndex(signal).then((loaded) =>
      setDayIndex((current) => loaded ?? current ?? { days: [] })
    );
    const fetched = await fetchLatest(signal);
    const next = fetched.status === 'ready' ? toReady(fetched.data) : fetched;
    // Neither a failure nor an outdated cache may take away what is on screen.
    setTrends((current) =>
      current.status === 'ready' && (next.status !== 'ready' || !isNewer(next.data, current.data))
        ? toReady(current.data)
        : next
    );
    await indexLoaded;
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

  return { trends, dayIndex, reload, refresh, isRefreshing };
}
