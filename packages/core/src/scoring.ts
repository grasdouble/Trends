import type { Trend, Trends } from './repository.ts';
import type { TrendWindow } from './window.ts';
import { GAIN_FLOORS, TREND_WINDOWS, WINDOW_DAYS } from './window.ts';

/** One entry of `GET /repos/{owner}/{repo}/stargazers/history`. */
export type StarWeek = {
  /** Unix seconds of Sunday 00:00 UTC. It names the week: its days neither start nor end at midnight UTC. */
  week: number;
  total: number;
  /** Stars per day, starting Sunday. */
  days: readonly number[];
};

export type TrendMeasure = Trend & { starsAtStart: number };

const DAY_SECONDS = 86_400;
/**
 * GitHub does not document when its days end. As measured in December 2026 they are US Pacific days: the one named
 * after a date ends the next day at 08:00 UTC in winter and 07:00 UTC in summer. This covers both, plus an hour.
 */
const DAY_CLOSED_AFTER_SECONDS = 9 * 3_600;
const MIN_SCORED_STARS = 100;

/** Measures a window without applying its gain floor. `now` only serves to leave out the days not closed yet. */
export function measureTrend(
  currentStars: number,
  history: readonly StarWeek[],
  window: TrendWindow,
  now: Date
): TrendMeasure {
  const windowEnd = Math.floor((now.getTime() / 1000 - DAY_CLOSED_AFTER_SECONDS) / DAY_SECONDS) * DAY_SECONDS;
  const windowStart = windowEnd - WINDOW_DAYS[window] * DAY_SECONDS;

  let gain = 0;
  let starsSinceWindowEnd = 0;
  for (const { week, days } of history) {
    for (const [index, stars] of days.entries()) {
      const day = week + index * DAY_SECONDS;
      if (day >= windowEnd) starsSinceWindowEnd += stars;
      else if (day >= windowStart) gain += stars;
    }
  }

  const starsAtStart = Math.max(0, currentStars - gain - starsSinceWindowEnd);
  return { gain, starsAtStart, score: gain / Math.sqrt(Math.max(starsAtStart, MIN_SCORED_STARS)) };
}

/** Trends of a repository in the windows where it reaches the gain floor; empty when it is not trending. */
export function computeTrends(currentStars: number, history: readonly StarWeek[], now: Date): Trends {
  const trends: Trends = {};
  for (const window of TREND_WINDOWS) {
    const { gain, score } = measureTrend(currentStars, history, window, now);
    if (gain >= GAIN_FLOORS[window]) trends[window] = { gain, score };
  }
  return trends;
}
