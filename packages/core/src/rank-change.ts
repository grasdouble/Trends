import type { Recommendation } from './recommendations.ts';

/** Ranks gained since the previous ranking, negative when lost; `new` when the repository was not in it. */
export type RankChange = number | 'new';

/** @param previous the previous ranking, for the same view, window, profile and dismissed repositories */
export function createRankComparer(previous: readonly Recommendation[]): (id: number, rank: number) => RankChange {
  const previousRanks = new Map(previous.map(({ repository }, index) => [repository.id, index + 1]));
  return (id, rank) => {
    const previousRank = previousRanks.get(id);
    return previousRank === undefined ? 'new' : previousRank - rank;
  };
}
