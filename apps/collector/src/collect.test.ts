import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PoolEntry } from './pool.ts';
import { collect } from './collect.ts';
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
  /** Without activity; the owner is an organization unless its account has a creation date. */
  inactive?: { ownerCreatedAt?: string; hasIssuesEnabled?: boolean };
  history?: () => Response;
};

/** GitHub API where every search returns all the given repositories. */
function fakeGitHub(repositories: Record<number, FakeRepository>) {
  const historyRequests: number[] = [];
  const respond = (url: URL, init?: RequestInit): Response => {
    if (url.pathname === '/search/repositories') {
      return Response.json({ items: Object.keys(repositories).map((id) => ({ id: Number(id), node_id: id })) });
    }
    if (url.pathname === '/graphql') {
      const { variables } = JSON.parse(init?.body as string) as { variables: { ids: string[] } };
      const errors: object[] = [];
      const nodes = variables.ids.map((id, index) => {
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
          stargazerCount: 10_000,
          isPrivate: false,
          isArchived: repository.archived ?? false,
          primaryLanguage: null,
          repositoryTopics: { nodes: [] },
          createdAt: '2026-12-20T00:00:00Z',
          pushedAt: '2026-12-27T22:00:00Z',
          licenseInfo: { spdxId: 'MIT' },
          homepageUrl: null,
          forkCount: repository.inactive ? 0 : 1_000,
          hasIssuesEnabled: repository.inactive?.hasIssuesEnabled ?? true,
          issues: { totalCount: repository.inactive ? 0 : 50 },
          pullRequests: { totalCount: repository.inactive ? 0 : 50 },
          watchers: { totalCount: repository.inactive ? 0 : 50 },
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
    fetch: (input, init) => Promise.resolve(respond(new URL(input as string), init)),
    sleep: () => Promise.resolve(),
  });
  return { github, historyRequests };
}

const run = (github: GitHubClient, previousPool: PoolEntry[] = [], limit = 900) =>
  collect({ github, fetchTrendingPage: null, previousPool, limit, now });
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
    const { trends } = await collect({ github, fetchTrendingPage, previousPool: [], limit: 900, now });
    expect(trends.repositories).toHaveLength(1);
    expect(warnings).toHaveBeenCalledWith(expect.stringContaining('Trending page skipped'));
  });
});
