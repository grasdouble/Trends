import type { CollectedRepository, EmergingRepository, StarAcceleration } from './repository.ts';
import type { StarWeek } from './scoring.ts';
import type { UserState } from './user-state.ts';
import { createMatcher } from './profile.ts';
import { completeDaysEnd, DAY_SECONDS, listDailyStars, measureTrend } from './scoring.ts';
import { USUAL_WEEKS } from './window.ts';

/** Stars 7 days ago from which a repository is no longer small. */
const MAX_STARS_AT_START = 1_000;
/** Also leaves at least 3 full weeks to tell what is usual. */
const MIN_AGE_DAYS = 30;
/** Below this usual week, a handful of stars would pass for an acceleration. */
const MIN_USUAL = 10;
const MIN_ACCELERATION = 2;
const WEEK_DAYS = 7;

/** `undefined` when the repository is not **Emerging**. */
export function computeAcceleration(
  { stars, createdOn }: Pick<CollectedRepository, 'stars'> & { createdOn: string },
  history: readonly StarWeek[],
  now: Date
): StarAcceleration | undefined {
  const created = Date.parse(createdOn) / 1000;
  const today = Date.parse(now.toISOString().slice(0, 10)) / 1000;
  if (today - created < MIN_AGE_DAYS * DAY_SECONDS) return undefined;

  const { gain, starsAtStart } = measureTrend(stars, history, '7d', now);
  if (starsAtStart >= MAX_STARS_AT_START) return undefined;

  const dailyStars = listDailyStars(history, now, (USUAL_WEEKS + 1) * WEEK_DAYS);
  const start = completeDaysEnd(now) - dailyStars.length * DAY_SECONDS;
  const weeks: number[] = [];
  for (let day = 0; day < USUAL_WEEKS * WEEK_DAYS; day += WEEK_DAYS) {
    // The day of the creation is not a full one.
    if (start + day * DAY_SECONDS <= created) continue;
    weeks.push(dailyStars.slice(day, day + WEEK_DAYS).reduce((sum, count) => sum + count, 0));
  }

  const usual = median(weeks);
  const acceleration = gain / Math.max(usual, MIN_USUAL);
  return acceleration >= MIN_ACCELERATION ? { gain, usual, acceleration } : undefined;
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
