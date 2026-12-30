import type { SweepTier } from '@grasdouble/trends_core';
import { SWEEP_RECENT_PUSH_DAYS, SWEEP_TIERS } from '@grasdouble/trends_core';

import type { GitHubClient } from './github-client.ts';
import type { Candidate } from './pool.ts';
import { RateLimitError } from './github-client.ts';
import { errorMessage, warn } from './log.ts';

/** GitHub returns no more results than this, whatever the number of matches. */
const SEARCH_CAP = 1_000;
/** Aimed at when slicing: creations are not spread evenly, and a slice over the cap has to be sliced again. */
const SLICE_TARGET = 700;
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
  nodes: ({ id: string; fullDatabaseId: string; stargazerCount: number; createdAt: string } | null)[];
};

export type SweptRepository = Candidate & {
  stars: number;
  /** ISO 8601 date-time. */
  createdAt: string;
};

export type Sweep = {
  repositories: SweptRepository[];
  /** Whether every query succeeded: otherwise, repositories are missing. */
  isComplete: boolean;
};

/** Repositories created between two Unix times in seconds, both included. */
type Slice = { qualifiers: string; from: number; to: number; isRetry?: boolean };

/**
 * Reads the stars of every repository matching a tier of the sweep, one query at a time: GitHub limits the computing
 * time per minute. Never throws: a slice that fails twice is left out, and an exhausted budget ends the sweep.
 * @param deadline Unix time in milliseconds after which no query starts
 */
export async function sweepRepositories(github: GitHubClient, now: Date, deadline: number): Promise<Sweep> {
  const repositories = new Map<number, SweptRepository>();
  const slices = SWEEP_TIERS.map((tier) => toSlice(tier, now));
  let isComplete = true;

  for (let slice = slices.shift(); slice; slice = slices.shift()) {
    try {
      slices.unshift(...(await readSlice(slice)));
    } catch (error) {
      if (error instanceof RateLimitError) {
        warn(`Sweep interrupted after ${repositories.size} repositories: ${error.message}`);
        isComplete = false;
        break;
      }
      if (slice.isRetry) {
        warn(`Sweep of "${toQuery(slice)}" skipped: ${errorMessage(error)}`);
        isComplete = false;
      } else slices.push({ ...slice, isRetry: true });
    }
  }
  return { repositories: [...repositories.values()], isComplete };

  /** @returns the smaller slices to read instead when this one is over the cap */
  async function readSlice(slice: Slice): Promise<Slice[]> {
    let after: string | null = null;
    do {
      if (Date.now() >= deadline) throw new RateLimitError('time budget exhausted');
      const { repositoryCount, pageInfo, nodes } = await search(github, toQuery(slice), after);
      if (repositoryCount > SEARCH_CAP && slice.to > slice.from) return split(slice, repositoryCount);
      for (const node of nodes) {
        if (!node) continue;
        const id = Number(node.fullDatabaseId);
        repositories.set(id, { id, nodeId: node.id, stars: node.stargazerCount, createdAt: node.createdAt });
      }
      after = pageInfo.hasNextPage ? pageInfo.endCursor : null;
    } while (after !== null);
    return [];
  }
}

async function search(github: GitHubClient, query: string, after: string | null): Promise<SearchPage> {
  const { data, errors } = await github.graphql<{ search: SearchPage | null }>(QUERY, { query, after });
  if (errors?.length || !data?.search) throw new Error(errors?.[0]?.message ?? 'no result');
  return data.search;
}

function toSlice({ minAgeDays, maxAgeDays, minStars, lastPush }: SweepTier, now: Date): Slice {
  const secondsAgo = (days: number) => Math.floor((now.getTime() - days * DAY_MS) / 1000);
  const recentPush = toDateTime(secondsAgo(SWEEP_RECENT_PUSH_DAYS));
  const pushed = lastPush && ` pushed:${lastPush === 'recent' ? '>=' : '<'}${recentPush}`;
  return {
    qualifiers: `is:public archived:false stars:>=${minStars}${pushed ?? ''}`,
    // The older tier has the limit.
    from: secondsAgo(maxAgeDays) + 1,
    to: secondsAgo(minAgeDays),
  };
}

const toDateTime = (seconds: number) => new Date(seconds * 1000).toISOString().replace('.000Z', 'Z');
const toQuery = ({ qualifiers, from, to }: Slice) => `${qualifiers} created:${toDateTime(from)}..${toDateTime(to)}`;

/** Slices of equal durations, without gap nor overlap. */
function split({ qualifiers, from, to }: Slice, count: number): Slice[] {
  const seconds = to - from + 1;
  const parts = Math.min(Math.ceil(count / SLICE_TARGET), seconds);
  const startOf = (part: number) => from + Math.floor((part * seconds) / parts);
  return Array.from({ length: parts }, (_, part) => ({ qualifiers, from: startOf(part), to: startOf(part + 1) - 1 }));
}
