import type { Repository, RepositoryDetails, TrendingRepository, TrendsData } from './repository.ts';
import type { StarWeek } from './scoring.ts';
import { computeTrends, listDailyStars } from './scoring.ts';

export type MeasuredRepository = {
  repository: Repository & RepositoryDetails;
  /** At least the `HISTORY_WEEKS` most recent weeks. */
  history: readonly StarWeek[];
};

/** Builds the published document, keeping only repositories trending in at least one window. */
export function buildTrendsData(measured: Iterable<MeasuredRepository>, now: Date): TrendsData {
  const repositories: TrendingRepository[] = [];
  for (const { repository, history } of measured) {
    const trends = computeTrends(repository.stars, history, now);
    if (Object.keys(trends).length > 0) {
      repositories.push({ ...repository, trends, dailyStars: listDailyStars(history, now) });
    }
  }
  return { generatedAt: now.toISOString(), repositories };
}
