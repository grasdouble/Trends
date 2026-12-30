import type {
  EmergingRepository,
  Repository,
  RepositoryDetails,
  TrendingRepository,
  TrendsData,
} from './repository.ts';
import type { StarWeek } from './scoring.ts';
import { computeAcceleration } from './emerging.ts';
import { computeTrends, listDailyStars } from './scoring.ts';

export type MeasuredRepository = {
  repository: Repository & RepositoryDetails & { createdOn: string };
  /** At least the `HISTORY_WEEKS` most recent weeks. */
  history: readonly StarWeek[];
};

/** Builds the published document, keeping only repositories trending in at least one window and **Emerging** ones. */
export function buildTrendsData(measured: Iterable<MeasuredRepository>, now: Date): TrendsData {
  const repositories: TrendingRepository[] = [];
  const emerging: EmergingRepository[] = [];
  for (const { repository, history } of measured) {
    const trends = computeTrends(repository.stars, history, now);
    const acceleration = computeAcceleration(repository, history, now);
    const isTrending = Object.keys(trends).length > 0;
    if (!isTrending && !acceleration) continue;
    const dailyStars = listDailyStars(history, now);
    if (isTrending) repositories.push({ ...repository, trends, dailyStars });
    if (acceleration) emerging.push({ ...repository, emerging: acceleration, dailyStars });
  }
  return { generatedAt: now.toISOString(), repositories, emerging };
}
