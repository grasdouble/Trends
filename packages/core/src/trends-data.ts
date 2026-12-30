import type {
  EmergingRepository,
  Repository,
  RepositoryDetails,
  TrendingRepository,
  TrendsData,
} from './repository.ts';
import type { StarWeek } from './scoring.ts';
import { PUBLISHED_LIMITS } from './collection.ts';
import { computeAcceleration, selectEmerging } from './emerging.ts';
import { DEFAULT_PROFILE } from './profile.ts';
import { rankTrending } from './recommendations.ts';
import { computeTrends, listDailyStars } from './scoring.ts';
import { TREND_WINDOWS } from './window.ts';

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

/**
 * The complete document: keeps the best repositories up to `PUBLISHED_LIMITS`, plus every **Suspect** one. The best **Trending** ones are those
 * with the best rank in any window, so that each window keeps the top of its ranking.
 */
export function capTrendsData({ generatedAt, repositories, emerging = [] }: TrendsData): TrendsData {
  const isSuspect = ({ flag }: Repository) => flag?.level === 'suspect';

  const others = repositories.filter((repository) => !isSuspect(repository));
  const bestRanks = new Map<number, number>();
  for (const window of TREND_WINDOWS) {
    for (const [rank, { repository }] of rankTrending(others, window).entries()) {
      bestRanks.set(repository.id, Math.min(rank, bestRanks.get(repository.id) ?? rank));
    }
  }
  const trendingIds = new Set(
    [...bestRanks]
      .sort(([idA, rankA], [idB, rankB]) => rankA - rankB || idA - idB)
      .slice(0, PUBLISHED_LIMITS.trending)
      .map(([id]) => id)
  );
  const emergingIds = new Set(
    selectEmerging(
      emerging.filter((repository) => !isSuspect(repository)),
      { profile: DEFAULT_PROFILE, dismissed: [] }
    )
      .slice(0, PUBLISHED_LIMITS.emerging)
      .map(({ repository }) => repository.id)
  );
  return {
    generatedAt,
    repositories: repositories.filter((repository) => isSuspect(repository) || trendingIds.has(repository.id)),
    emerging: emerging.filter((repository) => isSuspect(repository) || emergingIds.has(repository.id)),
  };
}
