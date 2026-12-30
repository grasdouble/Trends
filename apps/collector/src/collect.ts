import type { TrendsData } from '@grasdouble/trends_core';
import { buildTrendsData } from '@grasdouble/trends_core';

import type { GitHubClient } from './github-client.ts';
import type { Candidate, PoolEntry } from './pool.ts';
import { resolveNames, searchCandidates } from './discovery.ts';
import { fetchHistories } from './histories.ts';
import { errorMessage, warn } from './log.ts';
import { fetchMetadata } from './metadata.ts';
import { selectPool } from './pool.ts';

/** Below this share of measured repositories, the previous data is better than the new one. */
const MIN_MEASURED_SHARE = 0.5;

type CollectOptions = {
  github: GitHubClient;
  /** Returns full names; `null` when this source is switched off. */
  fetchTrendingPage: (() => Promise<string[]>) | null;
  previousPool: readonly PoolEntry[];
  limit: number;
  now: Date;
};

export type Collected = {
  trends: TrendsData;
  /** State for the next run. */
  pool: PoolEntry[];
  counts: {
    trendingPage: number;
    searched: number;
    pool: number;
    eligible: number;
    measured: number;
    trending: number;
    emerging: number;
  };
};

/** @throws when the result is empty or mostly failed, and must not replace the previous one */
export async function collect(options: CollectOptions): Promise<Collected> {
  const { github, fetchTrendingPage, previousPool, limit, now } = options;

  const fromTrendingPage = fetchTrendingPage ? await readTrendingPage(github, fetchTrendingPage) : [];
  const fromSearch = await searchCandidates(github, limit, now);
  const selected = selectPool({ discovered: [...fromTrendingPage, ...fromSearch], previous: previousPool, now, limit });

  const { repositories, ineligible } = await fetchMetadata(github, selected);
  const eligible = selected.filter(({ id }) => !ineligible.has(id));
  const measured = await fetchHistories(
    github,
    eligible.flatMap(({ id }) => repositories.get(id) ?? [])
  );
  if (measured.length < eligible.length * MIN_MEASURED_SHARE) {
    throw new Error(`Only ${measured.length} of ${eligible.length} repositories could be measured`);
  }

  const trends = buildTrendsData(measured, now);
  if (trends.repositories.length === 0) throw new Error('No trending repository found');

  const scores = new Map(measured.map(({ repository }) => [repository.id, 0]));
  for (const { id, trends: byWindow } of trends.repositories) {
    scores.set(id, Math.max(...Object.values(byWindow).map(({ score }) => score)));
  }

  const emergingIds = new Set(trends.emerging?.map(({ id }) => id));

  return {
    trends,
    // Repositories that could not be measured keep their previous state. Suspect ones are the first to leave the pool.
    pool: eligible.map((entry) => {
      const isSuspect = repositories.get(entry.id)?.flag?.level === 'suspect';
      if (isSuspect) return { ...entry, bestScore: 0, isEmerging: undefined };
      const score = scores.get(entry.id);
      if (score === undefined) return entry;
      return { ...entry, bestScore: score, isEmerging: emergingIds.has(entry.id) || undefined };
    }),
    counts: {
      trendingPage: fromTrendingPage.length,
      searched: fromSearch.length,
      pool: selected.length,
      eligible: eligible.length,
      measured: measured.length,
      trending: trends.repositories.length,
      emerging: trends.emerging?.length ?? 0,
    },
  };
}

async function readTrendingPage(github: GitHubClient, fetchPage: () => Promise<string[]>): Promise<Candidate[]> {
  try {
    return await resolveNames(github, await fetchPage());
  } catch (error) {
    warn(`Trending page skipped: ${errorMessage(error)}`);
    return [];
  }
}
