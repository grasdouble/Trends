import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SWEEP_LIMIT } from '@grasdouble/trends_core';

import type { Collected } from './collect.ts';
import type { FakeSearch } from './fake-search.ts';
import type { PoolEntry } from './pool.ts';
import type { StarSnapshot } from './snapshots.ts';
import { collectCandidates, completeCollection } from './collect.ts';
import { answerSearch } from './fake-search.ts';
import { GitHubClient } from './github-client.ts';
import { selectPool } from './pool.ts';

const now = new Date('2026-12-28T03:00:00Z');
const lastWeek = {
  week: Date.parse('2026-12-20T00:00:00Z') / 1000,
  total: 700,
  days: [100, 100, 100, 100, 100, 100, 100],
};

type FakeRepository = {
  archived?: boolean;
  missing?: boolean;
  /** Left out of the searches. */
  unlisted?: boolean;
  createdAt?: string;
  stars?: number;
  /** Without activity; the owner is an organization unless its account has a creation date. */
  inactive?: { ownerCreatedAt?: string; hasIssuesEnabled?: boolean };
  history?: () => Response;
};

type FakeSweep = {
  repositories: FakeSearch;
  /** Takes the place of the answer from this query on. */
  failure?: { from: number; response: () => Response };
};

/** GitHub API where every search returns all the given repositories, except the unlisted ones and those of the sweep. */
function fakeGitHub(repositories: Record<number, FakeRepository>, sweep: FakeSweep = { repositories: [] }) {
  const sweptIds = new Set(sweep.repositories.map(({ id }) => id));
  let sweepQueries = 0;
  const historyRequests: number[] = [];
  const respond = (url: URL, init?: RequestInit): Response => {
    if (url.pathname === '/search/repositories') {
      return Response.json({
        items: Object.keys(repositories)
          .filter((id) => !sweptIds.has(Number(id)) && !repositories[Number(id)]?.unlisted)
          .map((id) => ({ id: Number(id), node_id: id })),
      });
    }
    if (url.pathname === '/graphql') {
      const { variables } = JSON.parse(init?.body as string) as {
        variables: { ids: string[] } | { query: string; after: string | null };
      };
      if ('query' in variables) {
        const { failure } = sweep;
        return failure && ++sweepQueries >= failure.from
          ? failure.response()
          : answerSearch(sweep.repositories, variables);
      }
      const errors: object[] = [];
      const nodes = variables.ids.map((nodeId, index) => {
        const id = nodeId.replace('R_', '');
        const repository = repositories[Number(id)];
        if (!repository || repository.missing) {
          errors.push({ type: 'NOT_FOUND', path: ['nodes', index], message: 'Could not resolve' });
          return null;
        }
        return {
          fullDatabaseId: id,
          nameWithOwner: `owner/${id}`,
          url: `https://github.com/owner/${id}`,
          description: null,
          stargazerCount: repository.stars ?? 10_000,
          isPrivate: false,
          isArchived: repository.archived ?? false,
          primaryLanguage: null,
          repositoryTopics: { nodes: [] },
          createdAt: repository.createdAt ?? '2026-12-20T00:00:00Z',
          pushedAt: '2026-12-27T22:00:00Z',
          licenseInfo: { spdxId: 'MIT' },
          homepageUrl: null,
          forkCount: repository.inactive ? 0 : 1_000,
          hasIssuesEnabled: repository.inactive?.hasIssuesEnabled ?? true,
          issues: { totalCount: repository.inactive ? 0 : 50 },
          pullRequests: { totalCount: repository.inactive ? 0 : 50 },
          watchers: { totalCount: repository.inactive ? 0 : 50 },
          latestRelease: null,
          owner: repository.inactive?.ownerCreatedAt ? { createdAt: repository.inactive.ownerCreatedAt } : {},
        };
      });
      return Response.json({ data: { nodes }, errors });
    }
    const id = Number(url.pathname.split('/')[2]);
    historyRequests.push(id);
    return repositories[id]?.history?.() ?? Response.json([lastWeek]);
  };
  const github = new GitHubClient({
    token: 'token',
    // Too close to wait for the hourly budget.
    deadline: Date.now() + 600_000,
    fetch: (input, init) => Promise.resolve(respond(new URL(input as string), init)),
    sleep: () => Promise.resolve(),
  });
  return { github, historyRequests };
}

const run = (github: GitHubClient, previousPool: PoolEntry[] = [], limit = 900) =>
  collectCandidates({ github, fetchTrendingPage: null, previousPool, limit, now });
const failing = (status: number, headers?: Record<string, string>) => () => new Response('', { status, headers });
const exhausted = failing(403, {
  'x-ratelimit-remaining': '0',
  'x-ratelimit-reset': String(Math.ceil(Date.now() / 1000) + 3000),
});

const warnings = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
beforeEach(() => void warnings.mockClear());

describe('collect', () => {
  it('measures each repository once, although several searches return it', async () => {
    const { github, historyRequests } = fakeGitHub({ 1: {}, 2: {} });
    const { trends, pool } = await run(github);
    expect(historyRequests).toEqual([1, 2]);
    expect(trends.repositories.map(({ id }) => id)).toEqual([1, 2]);
    expect(pool[0]?.bestScore).toBeGreaterThan(0);
  });

  it('drops archived and deleted repositories without requesting their history', async () => {
    const { github, historyRequests } = fakeGitHub({ 1: { archived: true }, 2: { missing: true }, 3: {} });
    const { pool } = await run(github);
    expect(historyRequests).toEqual([3]);
    expect(pool.map(({ id }) => id)).toEqual([3]);
  });

  it('continues after an isolated history failure and keeps the repository in the pool with its score', async () => {
    const { github } = fakeGitHub({ 1: { history: failing(404) }, 2: {}, 3: {} });
    const previous = { id: 1, nodeId: '1', lastDiscoveredAt: '2026-12-27T03:00:00.000Z', bestScore: 7 };
    const { trends, pool } = await run(github, [previous]);
    expect(trends.repositories.map(({ id }) => id)).toEqual([2, 3]);
    expect(pool.find(({ id }) => id === 1)?.bestScore).toBe(7);
    expect(warnings).toHaveBeenCalled();
  });

  it('keeps what was measured before the budget ran out and stops requesting', async () => {
    const repositories = Object.fromEntries(
      Array.from({ length: 40 }, (_, index) => [index + 1, index < 30 ? {} : { history: exhausted }])
    );
    const { github, historyRequests } = fakeGitHub(repositories);
    const { trends, pool } = await run(github);
    expect(trends.repositories).toHaveLength(30);
    expect(pool).toHaveLength(40);
    expect(historyRequests.length).toBeLessThan(40);
  });

  it('publishes the daily stars and the details, without any request of their own', async () => {
    const { github, historyRequests } = fakeGitHub({ 1: {} });
    const { trends } = await run(github);
    expect(historyRequests).toEqual([1]);
    expect(trends.repositories[0]).toMatchObject({
      // At 03:00 UTC, the 27th is still open: the 26th is the last day.
      dailyStars: [...Array<number>(23).fill(0), ...lastWeek.days],
      createdOn: '2026-12-20',
      pushedOn: '2026-12-27',
      license: 'MIT',
    });
  });

  describe('with an Emerging repository that is not trending', () => {
    const steady = (perDay: number) => () =>
      Response.json([{ ...lastWeek, total: perDay * 7, days: Array<number>(7).fill(perDay) }]);
    const small = { createdAt: '2026-01-01T00:00:00Z', stars: 400 };
    const previous = {
      id: 2,
      nodeId: '2',
      lastDiscoveredAt: '2026-12-27T03:00:00.000Z',
      bestScore: 0,
      isEmerging: true,
    };
    const idsNextDay = (pool: PoolEntry[]) =>
      selectPool({ discovered: [], previous: pool, now, limit: 1 }).map(({ id }) => id);

    it('publishes it apart, and retains it before the trending ones when the pool is full', async () => {
      const { github, historyRequests } = fakeGitHub({ 1: {}, 2: { ...small, history: steady(5) } });
      const { trends, pool, counts } = await run(github);
      expect(historyRequests).toEqual([1, 2]);
      expect(trends.repositories.map(({ id }) => id)).toEqual([1]);
      expect(trends.emerging).toMatchObject([{ id: 2, emerging: { gain: 35, usual: 0, acceleration: 3.5 } }]);
      expect(counts).toMatchObject({ trending: 1, emerging: 1 });
      expect(idsNextDay(JSON.parse(JSON.stringify(pool)) as PoolEntry[])).toEqual([2]);
    });

    it('drops it once it is no longer Emerging, but not because it could not be measured', async () => {
      const calm = await run(fakeGitHub({ 1: {}, 2: { ...small, history: steady(1) } }).github, [previous]);
      expect(idsNextDay(calm.pool)).toEqual([1]);
      const failed = await run(fakeGitHub({ 1: {}, 2: { ...small, history: failing(404) } }).github, [previous]);
      expect(idsNextDay(failed.pool)).toEqual([2]);
    });

    it('does not retain it first when it is Suspect, even if it was not before', async () => {
      const { github } = fakeGitHub({ 1: {}, 2: { ...small, inactive: {}, history: steady(5) } });
      const { trends, pool } = await run(github, [previous]);
      expect(trends.emerging).toMatchObject([{ id: 2, flag: { level: 'suspect' } }]);
      expect(idsNextDay(pool)).toEqual([1]);
    });
  });

  it('publishes flags computed from the metadata', async () => {
    const { github } = fakeGitHub({
      1: {},
      2: { inactive: {} },
      3: { inactive: { hasIssuesEnabled: false } },
      4: { inactive: { hasIssuesEnabled: false, ownerCreatedAt: '2026-12-19T00:00:00Z' } },
    });
    const { trends } = await run(github);
    expect(trends.repositories.map(({ flag }) => flag)).toEqual([
      undefined,
      { level: 'suspect', reasons: ['few-forks', 'few-contributions', 'few-watchers'] },
      { level: 'caution', reasons: ['few-forks', 'few-watchers'] },
      { level: 'suspect', reasons: ['few-forks', 'few-watchers', 'new-owner'] },
    ]);
  });

  it('measures Suspect repositories but evicts them from the pool first', async () => {
    const { github, historyRequests } = fakeGitHub({
      1: { inactive: {} },
      2: {},
      3: { inactive: {}, history: failing(404) },
    });
    const previous = { id: 3, nodeId: '3', lastDiscoveredAt: '2026-12-27T03:00:00.000Z', bestScore: 99 };
    const { trends, pool } = await run(github, [previous]);
    expect(historyRequests).toEqual([1, 2, 3]);
    expect(trends.repositories.map(({ id }) => id)).toEqual([1, 2]);
    expect(pool.filter(({ bestScore }) => bestScore === 0).map(({ id }) => id)).toEqual([1, 3]);
    expect(selectPool({ discovered: [], previous: pool, now, limit: 1 }).map(({ id }) => id)).toEqual([2]);
  });

  it('fails when most repositories could not be measured', async () => {
    const { github } = fakeGitHub({ 1: {}, 2: { history: failing(404) }, 3: { history: failing(404) } });
    await expect(run(github)).rejects.toThrow('Only 1 of 3');
  });

  it('fails when nothing is trending', async () => {
    await expect(run(fakeGitHub({ 1: { history: () => Response.json([]) } }).github)).rejects.toThrow('No trending');
    await expect(run(fakeGitHub({}).github)).rejects.toThrow('No trending');
  });

  it('continues without the trending page when it cannot be read', async () => {
    const { github } = fakeGitHub({ 1: {} });
    const fetchTrendingPage = () => Promise.reject(new Error('No repository found'));
    const { trends } = await collectCandidates({ github, fetchTrendingPage, previousPool: [], limit: 900, now });
    expect(trends.repositories).toHaveLength(1);
    expect(warnings).toHaveBeenCalledWith(expect.stringContaining('Trending page skipped'));
  });

  describe('with the sweep', () => {
    const createdAt = '2026-12-20T00:00:00Z';
    const swept = (id: number, stars = 5_000) => ({ id, stars, createdAt });
    const previousSnapshot: StarSnapshot = { takenAt: '2026-12-27T03:00:00.000Z', stars: [[2, 4_000]] };
    const startedAt = new Date('2026-12-28T03:10:00Z');
    const complete = (github: GitHubClient, { trends, pool }: Collected, limit = 10) =>
      completeCollection({
        github,
        // The steps only share files.
        partial: JSON.parse(JSON.stringify({ trends, pool })) as Collected,
        sweep: { snapshots: [previousSnapshot], limit, budget: 60_000, startedAt },
      });
    const runSweep = async (github: GitHubClient, previousPool: PoolEntry[] = [], limit = 10) =>
      complete(github, await run(github, previousPool), limit);
    const sweptEntry = (id: number): PoolEntry => ({
      id,
      nodeId: `R_${id}`,
      lastDiscoveredAt: '2026-12-27T03:00:00.000Z',
      bestScore: 9,
      fromSweep: true,
    });

    it('adds the movers to the other candidates, up to their own limit, and takes a snapshot of everything', async () => {
      const { github, historyRequests } = fakeGitHub(
        { 1: {}, 2: {}, 3: {}, 4: {} },
        { repositories: [swept(2), swept(3, 60), swept(4, 3_000)] }
      );
      const { trends, pool, snapshot } = await runSweep(github, [], 2);
      expect(historyRequests).toEqual([1, 2, 4]);
      expect(trends.repositories.map(({ id }) => id)).toEqual([1, 2, 4]);
      expect(pool.map(({ id, fromSweep }) => [id, fromSweep])).toEqual([
        [1, undefined],
        [2, true],
        [4, true],
      ]);
      expect(snapshot).toEqual({
        takenAt: startedAt.toISOString(),
        stars: [
          [2, 5_000],
          [3, 60],
          [4, 3_000],
        ],
      });
      // They never take the place of the other candidates the next day.
      expect(selectPool({ discovered: [], previous: pool, now, limit: 900 }).map(({ id }) => id)).toEqual([1]);
    });

    it('forgets the movers that turn out to be calm or Suspect, but not those that could not be measured', async () => {
      const { github } = fakeGitHub(
        { 1: {}, 2: { history: () => Response.json([]) }, 3: { inactive: {} }, 4: { history: failing(404) } },
        { repositories: [swept(2), swept(3), swept(4)] }
      );
      const { trends, pool } = await runSweep(github, [sweptEntry(4)]);
      expect(trends.repositories.map(({ id }) => id)).toEqual([1]);
      expect(pool.map(({ id, bestScore }) => [id, bestScore > 0])).toEqual([
        [1, true],
        [4, true],
      ]);
    });

    it.each([
      ['errors', () => new Response('', { status: 502 })],
      ['a secondary limit', () => new Response('secondary rate limit', { status: 403 })],
      ['an exhausted budget', () => Response.json({ errors: [{ type: 'RATE_LIMITED', message: 'Exhausted' }] })],
    ])(
      'publishes the rest when the sweep fails because of %s, and keeps the previous snapshot',
      async (_, response) => {
        const { github } = fakeGitHub({ 1: {}, 2: {} }, { repositories: [swept(2)], failure: { from: 1, response } });
        const { trends, snapshot } = await runSweep(github);
        expect(trends.repositories.map(({ id }) => id)).toEqual([1]);
        // It is the collection of the day all the same: the retries must not start over.
        expect(trends).not.toHaveProperty('isPartial');
        expect(snapshot).toBeNull();
        expect(warnings).toHaveBeenCalled();
      }
    );

    it('uses what an interrupted sweep found and what the previous ones did, without a snapshot', async () => {
      const { github } = fakeGitHub(
        { 1: {}, 2: {}, 3: { unlisted: true } },
        { repositories: [swept(2)], failure: { from: 2, response: () => new Response('', { status: 502 }) } }
      );
      const { trends, snapshot } = await runSweep(github, [sweptEntry(3)]);
      expect(trends.repositories.map(({ id }) => id)).toEqual([1, 2, 3]);
      expect(snapshot).toBeNull();
    });

    it('takes no snapshot when the latest one is younger than 12 hours', async () => {
      const { github } = fakeGitHub({ 1: {}, 2: {} }, { repositories: [swept(2)] });
      const young: StarSnapshot = { takenAt: '2026-12-28T00:00:00.000Z', stars: [[2, 4_000]] };
      const { snapshot } = await completeCollection({
        github,
        partial: JSON.parse(JSON.stringify(await run(github, []))) as Collected,
        sweep: { snapshots: [previousSnapshot, young], limit: 10, budget: 60_000, startedAt },
      });
      expect(snapshot).toBeNull();
    });

    it('publishes the rest when the budget runs out during the movers', async () => {
      const { github } = fakeGitHub({ 1: {}, 2: { history: exhausted } }, { repositories: [swept(2)] });
      const { trends, snapshot } = await runSweep(github);
      expect(trends.repositories.map(({ id }) => id)).toEqual([1]);
      expect(snapshot).not.toBeNull();
    });

    it('marks the first step as partial until the second one adds the rest, for the same day', async () => {
      const { github, historyRequests } = fakeGitHub({ 1: {}, 2: {} }, { repositories: [swept(2)] });
      const partial = await run(github);
      expect(partial.trends).toMatchObject({ isPartial: true, repositories: [{ id: 1 }] });
      const { trends } = await complete(github, partial);
      expect(trends).not.toHaveProperty('isPartial');
      expect(trends).toMatchObject({ generatedAt: now.toISOString(), repositories: [{ id: 1 }, { id: 2 }] });
      expect(historyRequests).toEqual([1, 2]);
    });

    it('goes on with what the previous sweeps found in the retry of a run that stopped after the first step', async () => {
      const previous = [sweptEntry(2), { ...sweptEntry(3), bestScore: 0, isEmerging: true }];
      const { github } = fakeGitHub(
        { 1: {}, 2: { unlisted: true }, 3: { unlisted: true } },
        { repositories: [], failure: { from: 1, response: () => new Response('', { status: 502 }) } }
      );
      const stopped = await run(github, previous);
      expect(stopped.pool.filter(({ fromSweep }) => fromSweep)).toEqual(previous);
      const { trends } = await runSweep(github, JSON.parse(JSON.stringify(stopped.pool)) as PoolEntry[]);
      expect(trends.repositories.map(({ id }) => id)).toEqual([1, 2, 3]);
    });

    it('completes the collection and keeps the state when the second step breaks', async () => {
      const { github } = fakeGitHub({ 1: {} });
      const { trends, pool } = await run(github, [sweptEntry(2)]);
      const broken = { takenAt: '', stars: 1 } as unknown as StarSnapshot;
      const completed = await completeCollection({
        github,
        partial: { trends, pool },
        sweep: { snapshots: [broken], limit: 10, budget: 60_000, startedAt },
      });
      expect(completed.trends).not.toHaveProperty('isPartial');
      expect(completed.trends.repositories.map(({ id }) => id)).toEqual([1]);
      expect(completed).toMatchObject({ pool, snapshot: null });
    });

    it('skips the Suspect movers without requesting their history, and fills their places', async () => {
      const { github, historyRequests } = fakeGitHub(
        { 1: {}, 2: { inactive: {} }, 3: {}, 4: { inactive: {} }, 5: {}, 6: {} },
        { repositories: [swept(2, 9_000), swept(3, 8_000), swept(4, 7_000), swept(5, 6_000), swept(6, 5_000)] }
      );
      const { trends, pool, counts } = await runSweep(github, [], 2);
      expect(historyRequests).toEqual([1, 3, 5]);
      expect(trends.repositories.map(({ id }) => id)).toEqual([1, 3, 5]);
      expect(pool.map(({ id }) => id)).toEqual([1, 3, 5]);
      expect(counts).toMatchObject({ skippedSuspects: 2, eligible: 2, measured: 2 });
    });

    it('still measures 2,200 movers when more than a quarter of them are Suspect', async () => {
      const ids = Array.from({ length: 3_200 }, (_, index) => index + 2);
      const { github, historyRequests } = fakeGitHub(
        { 1: {}, ...Object.fromEntries(ids.map((id) => [id, id % 7 < 2 ? { inactive: {} } : {}])) },
        {
          repositories: ids.map((id) => ({
            ...swept(id, 10_000 - id),
            createdAt: new Date(Date.parse(createdAt) + id * 1000).toISOString(),
          })),
        }
      );
      const { trends } = await runSweep(github, [], SWEEP_LIMIT);
      expect(historyRequests).toHaveLength(1 + SWEEP_LIMIT);
      expect(new Set(historyRequests).size).toBe(1 + SWEEP_LIMIT);
      expect(trends.repositories.some(({ flag }) => flag)).toBe(false);
    });

    it('measures a mover that turned Suspect a last time, even far in the ranking', async () => {
      const repositories = { 1: {}, 2: {}, 3: {}, 4: { inactive: {} } };
      // 4 barely rises.
      const sweep = { repositories: [swept(2, 9_000), swept(3, 8_000), swept(4, 60)] };
      const known = [{ ...sweptEntry(2), bestScore: 99 }, { ...sweptEntry(3), bestScore: 98 }, sweptEntry(4)];
      const first = await runSweep(fakeGitHub(repositories, sweep).github, known, 2);
      expect(first.trends.repositories.map(({ id, flag }) => [id, flag?.level])).toEqual([
        [1, undefined],
        [4, 'suspect'],
        [2, undefined],
      ]);
      expect(first.pool.map(({ id }) => id)).toEqual([1, 2]);

      const next = fakeGitHub(repositories, sweep);
      await runSweep(next.github, first.pool, 3);
      expect(next.historyRequests).toEqual([1, 2, 3]);
    });

    it('tries again the next day when the last measure of a Suspect mover fails', async () => {
      const { github } = fakeGitHub(
        { 1: {}, 2: { inactive: {}, history: failing(404) } },
        { repositories: [swept(2)] }
      );
      const { pool } = await runSweep(github, [sweptEntry(2)]);
      expect(pool).toMatchObject([{ id: 1 }, { id: 2, bestScore: 9 }]);
    });
  });
});
