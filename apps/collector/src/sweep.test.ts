import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { FakeSearch } from './fake-search.ts';
import { answerSearch } from './fake-search.ts';
import { GitHubClient } from './github-client.ts';
import { sweepRepositories } from './sweep.ts';

const now = new Date('2026-12-28T10:00:00Z');
const DAY_MS = 86_400_000;
const daysAgo = (days: number) => new Date(now.getTime() - days * DAY_MS).toISOString();

function setup(repositories: FakeSearch, respond?: (query: string, requests: number) => Response | undefined) {
  const queries: string[] = [];
  let concurrent = 0;
  let maxConcurrent = 0;
  const github = new GitHubClient({
    token: 'token',
    fetch: async (_, init) => {
      const { variables } = JSON.parse(init?.body as string) as { variables: { query: string; after: string | null } };
      queries.push(variables.query);
      maxConcurrent = Math.max(maxConcurrent, ++concurrent);
      await Promise.resolve();
      concurrent--;
      return respond?.(variables.query, queries.length) ?? answerSearch(repositories, variables);
    },
    sleep: () => Promise.resolve(),
  });
  return { github, queries, maxConcurrent: () => maxConcurrent };
}

const sweep = (github: GitHubClient, deadline = Infinity) => sweepRepositories(github, now, deadline);

const warnings = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
beforeEach(() => void warnings.mockClear());

describe('sweepRepositories', () => {
  it('reads every repository beyond the 1,000 results of a search, however uneven the creations are', async () => {
    // Most of them within an hour.
    const repositories = Array.from({ length: 3_500 }, (_, index) => ({
      id: index + 1,
      stars: 60,
      createdAt:
        index < 3_000 ? new Date(now.getTime() - 3 * DAY_MS - index * 1000).toISOString() : daysAgo(index / 120),
    }));
    const { github, maxConcurrent } = setup(repositories);
    const { repositories: swept, isComplete } = await sweep(github);
    expect(isComplete).toBe(true);
    expect(swept.map(({ id }) => id).sort((a, b) => a - b)).toEqual(repositories.map(({ id }) => id));
    expect(swept.find(({ id }) => id === 1)).toEqual({ ...repositories[0], nodeId: 'R_1' });
    expect(maxConcurrent()).toBe(1);
  });

  it('keeps the thresholds of each age, up to 6 months', async () => {
    const { github } = setup([
      { id: 1, stars: 50, createdAt: daysAgo(29), pushedAt: daysAgo(20) },
      { id: 2, stars: 49, createdAt: daysAgo(29) },
      { id: 3, stars: 50, createdAt: daysAgo(31), pushedAt: daysAgo(6) },
      { id: 4, stars: 99, createdAt: daysAgo(31), pushedAt: daysAgo(8) },
      { id: 5, stars: 100, createdAt: daysAgo(179), pushedAt: daysAgo(8) },
      { id: 6, stars: 9_999, createdAt: daysAgo(181) },
      { id: 7, stars: 50, createdAt: daysAgo(30), pushedAt: daysAgo(1) },
    ]);
    const { repositories } = await sweep(github);
    expect(repositories.map(({ id }) => id).sort()).toEqual([1, 3, 5, 7]);
  });

  it('tries a failing slice again after the others, then goes on without it', async () => {
    const repositories = [
      { id: 1, stars: 60, createdAt: daysAgo(10) },
      { id: 2, stars: 100, createdAt: daysAgo(100) },
    ];
    const failure = () => Response.json({ data: { search: null }, errors: [{ message: 'Something went wrong' }] });
    const flaky = await sweep(setup(repositories, (_, requests) => (requests === 1 ? failure() : undefined)).github);
    expect(flaky.isComplete).toBe(true);
    expect(flaky.repositories.map(({ id }) => id).sort()).toEqual([1, 2]);

    const isYoung = (query: string) => !query.includes('pushed:');
    const broken = await sweep(setup(repositories, (query) => (isYoung(query) ? failure() : undefined)).github);
    expect(broken.isComplete).toBe(false);
    expect(broken.repositories.map(({ id }) => id)).toEqual([2]);
  });

  it('waits after a secondary limit, and keeps what it has once GitHub goes on refusing or time runs out', async () => {
    const repositories = [
      { id: 1, stars: 60, createdAt: daysAgo(10) },
      { id: 2, stars: 100, createdAt: daysAgo(100) },
    ];
    const refusal = () => new Response('You have exceeded a secondary rate limit', { status: 403 });
    const once = await sweep(setup(repositories, (_, requests) => (requests === 1 ? refusal() : undefined)).github);
    expect(once).toMatchObject({ isComplete: true, repositories: { length: 2 } });

    const refused = setup(repositories, (_, requests) => (requests > 1 ? refusal() : undefined));
    expect(await sweep(refused.github)).toMatchObject({ isComplete: false, repositories: [{ id: 1 }] });
    // Three attempts, without going on to the last tier.
    expect(refused.queries).toHaveLength(4);

    const late = setup(repositories);
    expect(await sweep(late.github, Date.now())).toEqual({ isComplete: false, repositories: [] });
    expect(late.queries).toEqual([]);
  });
});
