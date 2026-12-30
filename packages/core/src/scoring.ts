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

export const DAY_SECONDS = 86_400;
/**
 * GitHub does not document when its days end. As measured in December 2026 they are US Pacific days: the one named
 * after a date ends the next day at 08:00 UTC in winter and 07:00 UTC in summer. This covers both, plus an hour.
 */
export const DAY_CLOSED_AFTER_HOURS = 9;
/** A repository with fewer stars at the start of a window is scored as if it had this many. */
export const MIN_SCORED_STARS = 100;

/** Unix seconds of the first day not closed yet. */
export function completeDaysEnd(now: Date): number {
  return Math.floor((now.getTime() / 1000 - DAY_CLOSED_AFTER_HOURS * 3_600) / DAY_SECONDS) * DAY_SECONDS;
}

/** The last day that counts at this time, as `YYYY-MM-DD`. */
export function lastCompleteDay(now: Date): string {
  return new Date((completeDaysEnd(now) - DAY_SECONDS) * 1000).toISOString().slice(0, 10);
}

/** New stars of each of the last complete days, oldest first: those of the longest window unless told otherwise. */
export function listDailyStars(history: readonly StarWeek[], now: Date, length: number = WINDOW_DAYS['30d']): number[] {
  const dailyStars = Array.from({ length }, () => 0);
  const start = completeDaysEnd(now) - dailyStars.length * DAY_SECONDS;
  for (const { week, days } of history) {
    for (const [index, stars] of days.entries()) {
      const position = (week - start) / DAY_SECONDS + index;
      if (position >= 0 && position < dailyStars.length) dailyStars[position] = stars;
    }
  }
  return dailyStars;
}

/** Stars gained over a window, from the new stars of each of the last complete days, oldest first. */
export function gainOf(dailyStars: readonly number[], window: TrendWindow): number {
  return dailyStars.slice(-WINDOW_DAYS[window]).reduce((sum, stars) => sum + stars, 0);
}

/** The **Trend score**: stars gained over a window, relative to the size at its start. */
export function computeTrendScore(gain: number, starsAtStart: number): number {
  return gain / Math.sqrt(Math.max(starsAtStart, MIN_SCORED_STARS));
}

/** Measures a window without applying its gain floor. `now` only serves to leave out the days not closed yet. */
export function measureTrend(
  currentStars: number,
  history: readonly StarWeek[],
  window: TrendWindow,
  now: Date
): TrendMeasure {
  const windowEnd = completeDaysEnd(now);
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
  return { gain, starsAtStart, score: computeTrendScore(gain, starsAtStart) };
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
