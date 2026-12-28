import type { Trend, TrendingRepository } from './repository.ts';
import type { UserState } from './user-state.ts';
import type { TrendWindow } from './window.ts';
import { createMatcher } from './profile.ts';

export type Recommendation = {
  repository: TrendingRepository;
  /** Trend of the repository in the requested window. */
  trend: Trend;
};

/** Repositories trending in the window, by descending trend score, then ascending id. */
export function rankTrending(repositories: readonly TrendingRepository[], window: TrendWindow): Recommendation[] {
  const recommendations: Recommendation[] = [];
  for (const repository of repositories) {
    const trend = repository.trends[window];
    if (trend) recommendations.push({ repository, trend });
  }
  return recommendations.sort((a, b) => b.trend.score - a.trend.score || a.repository.id - b.repository.id);
}

/** The **All** view, **Suspect** repositories included: ranked trending ones minus excluded and dismissed ones. */
export function selectAll(
  repositories: readonly TrendingRepository[],
  window: TrendWindow,
  { profile, dismissed }: Pick<UserState, 'profile' | 'dismissed'>
): Recommendation[] {
  const isExcluded = createMatcher(profile.exclusions);
  const dismissedIds = new Set(dismissed.map(({ id }) => id));
  return rankTrending(
    repositories.filter((repository) => !dismissedIds.has(repository.id) && !isExcluded(repository)),
    window
  );
}

/** What a view shows unless the user asks for **Suspect** repositories. */
export function withoutSuspects(recommendations: readonly Recommendation[]): Recommendation[] {
  return recommendations.filter(({ repository }) => repository.flag?.level !== 'suspect');
}

/** What the **Suspect**-only mode shows: the **Suspect** ones, ranking kept. */
export function onlySuspects(recommendations: readonly Recommendation[]): Recommendation[] {
  return recommendations.filter(({ repository }) => repository.flag?.level === 'suspect');
}

/** The **For you** view: the part of **All** matching any taste; empty without tastes. */
export function selectForYou(
  repositories: readonly TrendingRepository[],
  window: TrendWindow,
  state: Pick<UserState, 'profile' | 'dismissed'>
): Recommendation[] {
  const matchesTastes = createMatcher(state.profile.tastes);
  return selectAll(repositories, window, state).filter(({ repository }) => matchesTastes(repository));
}
