import type { SweepTier } from '@grasdouble/trends_core';
import { SWEEP_RECENT_PUSH_DAYS, SWEEP_TIERS } from '@grasdouble/trends_core';

import type { GitHubClient } from './github-client.ts';
import type { Candidate } from './pool.ts';
import { RateLimitError } from './github-client.ts';
import { errorMessage, notice, warn } from './log.ts';

/** GitHub returns no more results than this, whatever the number of matches. */
const SEARCH_CAP = 1_000;
/** Aimed at when slicing: creations are not spread evenly, and a slice over the cap has to be sliced again. */
const SLICE_TARGET = 700;
/** Share of the expected repositories from which a sweep can be compared with the next one. */
const MIN_COVERAGE = 0.95;
const DAY_MS = 86_400_000;

const QUERY = `query ($query: String!, $after: String) {
  search(query: $query, type: REPOSITORY, first: 100, after: $after) {
    repositoryCount
    pageInfo { hasNextPage endCursor }
    nodes { ... on Repository { id fullDatabaseId stargazerCount createdAt } }
  }
}`;

type SearchPage = {
  repositoryCount: number;
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
  /** Null for a repository that the token may not read. */
  nodes: ({ id: string; fullDatabaseId: string; stargazerCount: number; createdAt: string } | null)[];
};

export type SweptRepository = Candidate & {
  stars: number;
  /** ISO 8601 date-time. */
  createdAt: string;
};

export type Sweep = {
  repositories: SweptRepository[];
  /**
   * Whether it reached its end with at least `MIN_COVERAGE` of the expected repositories. Those are the matches that GitHub
   * counts for each whole tier, before any slicing: a slice that cannot be read is still expected.
   */
  isComplete: boolean;
  /** Whether a slice could not be read: a repository can then be absent whatever its stars. */
  hasGaps: boolean;
};

/** Repositories created between two Unix times in seconds, both included. */
type Slice = { tier: SweepTier; qualifiers: string; from: number; to: number; isRetry?: boolean };

/**
 * Reads the stars of every repository matching a tier of the sweep, one query at a time: GitHub limits the computing
 * time per minute. Never throws: a slice that fails twice is left out, and an exhausted budget ends the sweep.
 * @param deadline Unix time in milliseconds after which no query starts
 */
export async function sweepRepositories(github: GitHubClient, now: Date, deadline: number): Promise<Sweep> {
  const repositories = new Map<number, SweptRepository>();
  const slices = SWEEP_TIERS.map((tier) => toSlice(tier, now));
  const refusals = new Set<string>();
  /** By tier, once one of its pages is read: the first one always covers the whole tier. */
  const expected = new Map<SweepTier, number>();
  let refusedCount = 0;
  let isInterrupted = false;
  let hasGaps = false;

  for (let slice = slices.shift(); slice; slice = slices.shift()) {
    try {
      slices.unshift(...(await readSlice(slice)));
    } catch (error) {
      if (error instanceof RateLimitError) {
        warn(`Sweep interrupted after ${repositories.size} repositories: ${error.message}`);
        isInterrupted = true;
        break;
      }
      if (slice.isRetry) {
        warn(`Sweep of "${toQuery(slice)}" skipped: ${errorMessage(error)}`);
        hasGaps = true;
      } else slices.push({ ...slice, isRetry: true });
    }
  }
  if (refusals.size > 0) notice(`Sweep without the repositories it may not read: ${[...refusals].join(' ')}`);
  // The refused ones were reached: nothing is missing because of a failure.
  const reached = repositories.size + refusedCount;
  const total = [...expected.values()].reduce((sum, count) => sum + count, 0);
  const isCovered = expected.size === SWEEP_TIERS.length && reached >= total * MIN_COVERAGE;
  if (!isInterrupted && !isCovered) warn(`Sweep incomplete: ${reached} repositories out of ${total} or more`);
  return {
    repositories: [...repositories.values()],
    isComplete: !isInterrupted && isCovered,
    hasGaps: isInterrupted || hasGaps,
  };

  /** @returns the smaller slices to read instead when this one is over the cap */
  async function readSlice(slice: Slice): Promise<Slice[]> {
    let after: string | null = null;
    let refusedInSlice = 0;
    do {
      if (Date.now() >= deadline) throw new RateLimitError('time budget exhausted');
      const { repositoryCount, pageInfo, nodes, refused } = await search(github, toQuery(slice), after);
      if (!expected.has(slice.tier)) expected.set(slice.tier, repositoryCount);
      for (const message of refused) refusals.add(message);
      if (repositoryCount > SEARCH_CAP && slice.to > slice.from) return split(slice, repositoryCount);
      for (const node of nodes) {
        if (!node) {
          refusedInSlice++;
          continue;
        }
        const id = Number(node.fullDatabaseId);
        repositories.set(id, { id, nodeId: node.id, stars: node.stargazerCount, createdAt: node.createdAt });
      }
      after = pageInfo.hasNextPage ? pageInfo.endCursor : null;
    } while (after !== null);
    // Only now: a slice that fails is read again from its start.
    refusedCount += refusedInSlice;
    return [];
  }
}

/**
 * An organization can refuse the addresses of GitHub Actions: its public repositories are then in the results, but each as
 * an error and a null node. They are left out, as nothing will make them readable. Any other error can hide more than that.
 * @throws when the page is not whole
 */
async function search(
  github: GitHubClient,
  query: string,
  after: string | null
): Promise<SearchPage & { refused: string[] }> {
  const { data, errors } = await github.graphql<{ search: SearchPage | null }>(QUERY, { query, after });
  const error = errors?.find(({ type }) => type !== 'FORBIDDEN') ?? (data?.search ? undefined : errors?.[0]);
  if (error) throw new Error(`${error.type ?? 'error'} at ${error.path?.join('.') ?? 'no path'}: ${error.message}`);
  if (!data?.search) throw new Error('no result');
  return { ...data.search, refused: errors?.map(({ message }) => message) ?? [] };
}

function toSlice(tier: SweepTier, now: Date): Slice {
  const { minAgeDays, maxAgeDays, minStars, lastPush } = tier;
  const secondsAgo = (days: number) => Math.floor((now.getTime() - days * DAY_MS) / 1000);
  const recentPush = toDateTime(secondsAgo(SWEEP_RECENT_PUSH_DAYS));
  const pushed = lastPush && ` pushed:${lastPush === 'recent' ? '>=' : '<'}${recentPush}`;
  return {
    tier,
    qualifiers: `is:public archived:false stars:>=${minStars}${pushed ?? ''}`,
    // The older tier has the limit.
    from: secondsAgo(maxAgeDays) + 1,
    to: secondsAgo(minAgeDays),
  };
}

const toDateTime = (seconds: number) => new Date(seconds * 1000).toISOString().replace('.000Z', 'Z');
const toQuery = ({ qualifiers, from, to }: Slice) => `${qualifiers} created:${toDateTime(from)}..${toDateTime(to)}`;

/** Slices of equal durations, without gap nor overlap. */
function split({ tier, qualifiers, from, to }: Slice, count: number): Slice[] {
  const seconds = to - from + 1;
  const parts = Math.min(Math.ceil(count / SLICE_TARGET), seconds);
  const startOf = (part: number) => from + Math.floor((part * seconds) / parts);
  return Array.from({ length: parts }, (_, part) => ({
    tier,
    qualifiers,
    from: startOf(part),
    to: startOf(part + 1) - 1,
  }));
}
