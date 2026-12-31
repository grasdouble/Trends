import type { MeasuredRepository, TrendsData } from '@grasdouble/trends_core';
import { buildTrendsData, capTrendsData } from '@grasdouble/trends_core';

import type { GitHubClient } from './github-client.ts';
import type { Metadata } from './metadata.ts';
import type { Candidate, PoolEntry } from './pool.ts';
import type { StarSnapshot } from './snapshots.ts';
import { resolveNames, searchCandidates } from './discovery.ts';
import { fetchHistories } from './histories.ts';
import { errorMessage, warn } from './log.ts';
import { fetchMetadata } from './metadata.ts';
import { chooseMovers, isWorthKeeping, selectMovers } from './movers.ts';
import { selectPool } from './pool.ts';
import { shouldAddSnapshot, takeSnapshot } from './snapshots.ts';
import { sweepRepositories } from './sweep.ts';

/** Below this share of measured repositories, the previous data is better than the new one. */
const MIN_MEASURED_SHARE = 0.5;

type CandidatesOptions = {
  github: GitHubClient;
  /** Returns full names; `null` when this source is switched off. */
  fetchTrendingPage: (() => Promise<string[]>) | null;
  previousPool: readonly PoolEntry[];
  limit: number;
  now: Date;
};

/** What a step of the collection writes. */
export type Collected = {
  trends: TrendsData;
  /** State for the next step or run. */
  pool: PoolEntry[];
  /** For the log. */
  counts: Record<string, number>;
};

/**
 * First step: measures what the searches, the trending page and the previous runs give. Its result can be published at
 * once, as partial. It leaves what the previous sweeps found as it was, for the second step or the next run.
 * @throws when the result is empty or mostly failed, and must not replace the previous one
 */
export async function collectCandidates(options: CandidatesOptions): Promise<Collected> {
  const { github, fetchTrendingPage, previousPool, limit, now } = options;

  const fromTrendingPage = fetchTrendingPage ? await readTrendingPage(github, fetchTrendingPage) : [];
  const fromSearch = await searchCandidates(github, limit, now);
  const selected = selectPool({ discovered: [...fromTrendingPage, ...fromSearch], previous: previousPool, now, limit });
  const batch = await measure(github, selected);
  if (batch.measured.length < batch.eligible.length * MIN_MEASURED_SHARE) {
    throw new Error(`Only ${batch.measured.length} of ${batch.eligible.length} repositories could be measured`);
  }
  const trends = buildTrendsData(batch.measured, now);
  if (trends.repositories.length === 0) throw new Error('No trending repository found');

  const selectedIds = new Set(selected.map(({ id }) => id));
  return {
    trends: { ...trends, isPartial: true },
    pool: [
      ...updateEntries(batch, trends),
      ...previousPool.filter(({ id, fromSweep }) => fromSweep && !selectedIds.has(id)),
    ],
    counts: {
      trendingPage: fromTrendingPage.length,
      searched: fromSearch.length,
      pool: selected.length,
      eligible: batch.eligible.length,
      measured: batch.measured.length,
      ...countRepositories(trends),
    },
  };
}

type SweepOptions = {
  /** Those of the last complete sweeps, oldest first. */
  snapshots: readonly StarSnapshot[];
  /** Repositories measured on top of the others. */
  limit: number;
  /** Longest duration, in milliseconds. */
  budget: number;
  startedAt: Date;
};

type CompletionOptions = {
  github: GitHubClient;
  /** Result of the first step. */
  partial: Pick<Collected, 'trends' | 'pool'>;
  /** `null` to only publish what the first step found. */
  sweep: SweepOptions | null;
};

/**
 * Second step: adds what the sweep finds. Whatever happens to it, the result is the complete collection of the day:
 * otherwise, a sweep that keeps failing would make every retry collect again.
 */
export async function completeCollection({ github, partial, sweep }: CompletionOptions): Promise<
  Collected & {
    /** To compare the next sweeps with; `null` without a complete sweep, or while the previous one is still young. */
    snapshot: StarSnapshot | null;
  }
> {
  const { trends, pool } = partial;
  let added: Awaited<ReturnType<typeof measureMovers>> | null = null;
  try {
    if (sweep) added = await measureMovers(github, partial, sweep);
  } catch (error) {
    warn(`Collection completed without the sweep: ${errorMessage(error)}`);
  }

  const all: TrendsData = {
    generatedAt: trends.generatedAt,
    repositories: [...trends.repositories, ...(added?.trends.repositories ?? [])],
    emerging: [...(trends.emerging ?? []), ...(added?.trends.emerging ?? [])],
  };
  const published = capTrendsData(all);
  return {
    trends: published,
    pool: added ? [...pool.filter(({ fromSweep }) => !fromSweep), ...added.pool] : pool,
    snapshot: added?.snapshot ?? null,
    counts: {
      ...added?.counts,
      ...countRepositories(all),
      publishedTrending: published.repositories.length,
      publishedEmerging: published.emerging?.length ?? 0,
    },
  };
}

async function measureMovers(
  github: GitHubClient,
  { trends: { generatedAt }, pool }: CompletionOptions['partial'],
  { snapshots, limit, budget, startedAt }: SweepOptions
) {
  const sweep = await sweepRepositories(github, startedAt, Date.now() + budget);
  const swept = sweep.repositories;
  const movers = selectMovers({
    swept,
    snapshots,
    previous: pool,
    excludedIds: new Set(pool.filter(({ fromSweep }) => !fromSweep).map(({ id }) => id)),
    now: startedAt,
  });
  const { chosen, unread, skippedSuspects } = await chooseMovers(github, movers, limit);
  const measured = await fetchHistories(
    github,
    chosen.map(({ repository }) => repository)
  );
  const batch: Batch = {
    // Without those that could not be measured: a Suspect one keeps its state, for the next run to try again.
    repositories: new Map(measured.map(({ repository }) => [repository.id, repository])),
    eligible: [...chosen.map(({ entry }) => entry), ...unread],
    measured,
  };
  // The same complete days as in the first step.
  const trends = buildTrendsData(batch.measured, new Date(generatedAt));
  return {
    trends,
    // The sweep finds its repositories again: only those worth measuring whatever their next stars are kept.
    pool: updateEntries(batch, trends).filter(isWorthKeeping),
    snapshot: sweep.isComplete && shouldAddSnapshot(snapshots, startedAt) ? takeSnapshot(sweep, startedAt) : null,
    counts: {
      swept: swept.length,
      movers: movers.length,
      skippedSuspects,
      eligible: chosen.length,
      measured: measured.length,
    },
  };
}

const countRepositories = ({ repositories, emerging }: TrendsData) => ({
  trending: repositories.length,
  emerging: emerging?.length ?? 0,
});

type Batch = Pick<Metadata, 'repositories'> & { eligible: PoolEntry[]; measured: MeasuredRepository[] };

/** In the given order, which decides what is left out when time runs out. */
async function measure(github: GitHubClient, entries: readonly PoolEntry[]): Promise<Batch> {
  const { repositories, ineligible } = await fetchMetadata(github, entries);
  const eligible = entries.filter(({ id }) => !ineligible.has(id));
  const measured = await fetchHistories(
    github,
    eligible.flatMap(({ id }) => repositories.get(id) ?? [])
  );
  return { repositories, eligible, measured };
}

/** Repositories that could not be measured keep their previous state. Suspect ones are the first to leave the pool. */
function updateEntries({ repositories, eligible, measured }: Batch, trends: TrendsData): PoolEntry[] {
  const scores = new Map(measured.map(({ repository }) => [repository.id, 0]));
  for (const { id, trends: byWindow } of trends.repositories) {
    scores.set(id, Math.max(...Object.values(byWindow).map(({ score }) => score)));
  }
  const emergingIds = new Set(trends.emerging?.map(({ id }) => id));
  return eligible.map((entry) => {
    const isSuspect = repositories.get(entry.id)?.flag?.level === 'suspect';
    if (isSuspect) return { ...entry, bestScore: 0, isEmerging: undefined };
    const score = scores.get(entry.id);
    if (score === undefined) return entry;
    return { ...entry, bestScore: score, isEmerging: emergingIds.has(entry.id) || undefined };
  });
}

async function readTrendingPage(github: GitHubClient, fetchPage: () => Promise<string[]>): Promise<Candidate[]> {
  try {
    return await resolveNames(github, await fetchPage());
  } catch (error) {
    warn(`Trending page skipped: ${errorMessage(error)}`);
    return [];
  }
}
