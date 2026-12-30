import { useCallback, useEffect, useState } from 'react';

import type { FetchedTrends } from './fetch-data.ts';
import { fetchDay } from './fetch-data.ts';

export type PastDay = {
  /** `YYYY-MM-DD` */
  day: string;
  ranking: { status: 'loading' } | FetchedTrends;
  retry: () => void;
};

/**
 * Loads a past day once it is picked, and again when newer latest data comes in, as flags may have changed.
 * @param day `null` for the latest data
 * @param latestVersion changes with the latest data
 */
export function usePastDay(day: string | null, latestVersion: string | undefined): PastDay | null {
  const [loaded, setLoaded] = useState<{ day: string; ranking: FetchedTrends } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (day === null) return;
    const controller = new AbortController();
    void fetchDay(day, controller.signal).then((ranking) => {
      if (controller.signal.aborted) return;
      // A failure may not take away what is on screen.
      setLoaded((current) =>
        current?.day === day && current.ranking.status === 'ready' && ranking.status !== 'ready'
          ? current
          : { day, ranking }
      );
    });
    return () => controller.abort();
  }, [day, latestVersion, attempt]);

  const retry = useCallback(() => {
    setLoaded(null);
    setAttempt((count) => count + 1);
  }, []);

  if (day === null) return null;
  return { day, ranking: loaded?.day === day ? loaded.ranking : { status: 'loading' }, retry };
}
