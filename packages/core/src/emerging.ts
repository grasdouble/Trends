import type { CollectedRepository, EmergingRepository, StarAcceleration } from './repository.ts';
import type { StarWeek } from './scoring.ts';
import type { UserState } from './user-state.ts';
import { createMatcher } from './profile.ts';
import { completeDaysEnd, DAY_SECONDS, listDailyStars, measureTrend } from './scoring.ts';
import { USUAL_WEEKS } from './window.ts';

export const EMERGING_THRESHOLDS = {
  /** Stars 7 days ago from which a repository is no longer small. */
  maxStarsAtStart: 1_000,
  /** Also leaves at least 3 full weeks to tell what is usual. */
  minAgeDays: 30,
  /** Below this usual week, a handful of stars would pass for an acceleration. */
  minUsual: 10,
  minAcceleration: 2,
};
const WEEK_DAYS = 7;

/** `undefined` when the repository is not **Emerging**. */
export function computeAcceleration(
  { stars, createdOn }: Pick<CollectedRepository, 'stars'> & { createdOn: string },
  history: readonly StarWeek[],
  now: Date
): StarAcceleration | undefined {
  const created = Date.parse(createdOn) / 1000;
  const today = Date.parse(now.toISOString().slice(0, 10)) / 1000;
  if (today - created < EMERGING_THRESHOLDS.minAgeDays * DAY_SECONDS) return undefined;

  const { gain, starsAtStart } = measureTrend(stars, history, '7d', now);
  if (starsAtStart >= EMERGING_THRESHOLDS.maxStarsAtStart) return undefined;

  const dailyStars = listDailyStars(history, now, (USUAL_WEEKS + 1) * WEEK_DAYS);
  const start = completeDaysEnd(now) - dailyStars.length * DAY_SECONDS;
  const weeks: number[] = [];
  for (let day = 0; day < USUAL_WEEKS * WEEK_DAYS; day += WEEK_DAYS) {
    // The day of the creation is not a full one.
    if (start + day * DAY_SECONDS <= created) continue;
    weeks.push(dailyStars.slice(day, day + WEEK_DAYS).reduce((sum, count) => sum + count, 0));
  }

  const usual = median(weeks);
  const acceleration = gain / Math.max(usual, EMERGING_THRESHOLDS.minUsual);
  return acceleration >= EMERGING_THRESHOLDS.minAcceleration ? { gain, usual, acceleration } : undefined;
}

/** @param values at least one */
function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = sorted.length >> 1;
  const upper = sorted[middle]!;
  return sorted.length % 2 === 1 ? upper : (sorted[middle - 1]! + upper) / 2;
}

/**
 * The **Emerging** view, **Suspect** repositories included: by descending acceleration, then ascending id, minus
 * excluded and dismissed ones. Tastes do not matter.
 */
export function selectEmerging(
  repositories: readonly EmergingRepository[],
  { profile, dismissed }: Pick<UserState, 'profile' | 'dismissed'>
): { repository: EmergingRepository }[] {
  const isExcluded = createMatcher(profile.exclusions);
  const dismissedIds = new Set(dismissed.map(({ id }) => id));
  return repositories
    .filter((repository) => !dismissedIds.has(repository.id) && !isExcluded(repository))
    .sort((a, b) => b.emerging.acceleration - a.emerging.acceleration || a.id - b.id)
    .map((repository) => ({ repository }));
}
