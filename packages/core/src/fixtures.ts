import type { TrendingRepository } from './repository.ts';

/** Test repository, trending with a score of 1 in the 7-day window unless overridden. */
export function trendingRepository(overrides: Partial<TrendingRepository> & { id: number }): TrendingRepository {
  return {
    fullName: `owner/repository-${overrides.id}`,
    url: `https://github.com/owner/repository-${overrides.id}`,
    description: null,
    language: null,
    topics: [],
    stars: 1_000,
    trends: { '7d': { gain: 50, score: 1 } },
    ...overrides,
  };
}
