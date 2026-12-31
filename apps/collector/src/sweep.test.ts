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

  it('keeps the thresholds of each age, up to a year', async () => {
    const { github } = setup([
      { id: 1, stars: 50, createdAt: daysAgo(29), pushedAt: daysAgo(20) },
      { id: 2, stars: 49, createdAt: daysAgo(29) },
      { id: 3, stars: 50, createdAt: daysAgo(31), pushedAt: daysAgo(6) },
      { id: 4, stars: 99, createdAt: daysAgo(31), pushedAt: daysAgo(8) },
      { id: 5, stars: 100, createdAt: daysAgo(179), pushedAt: daysAgo(8) },
      { id: 6, stars: 299, createdAt: daysAgo(181), pushedAt: daysAgo(1) },
      { id: 7, stars: 50, createdAt: daysAgo(30), pushedAt: daysAgo(1) },
      { id: 8, stars: 300, createdAt: daysAgo(181), pushedAt: daysAgo(6) },
      { id: 9, stars: 300, createdAt: daysAgo(364), pushedAt: daysAgo(6) },
      { id: 10, stars: 9_999, createdAt: daysAgo(181), pushedAt: daysAgo(8) },
      { id: 11, stars: 9_999, createdAt: daysAgo(366), pushedAt: daysAgo(1) },
    ]);
    const { repositories } = await sweep(github);
    expect(repositories.map(({ id }) => id).sort((a, b) => a - b)).toEqual([1, 3, 5, 7, 8, 9]);
  });

  it('tries a failing slice again after the others, then goes on without it', async () => {
    const repositories = [
      { id: 1, stars: 60, createdAt: daysAgo(10) },
      { id: 2, stars: 100, createdAt: daysAgo(100) },
    ];
    const failure = () => Response.json({ data: { search: null }, errors: [{ message: 'Something went wrong' }] });
    const flaky = await sweep(setup(repositories, (_, requests) => (requests === 1 ? failure() : undefined)).github);
    expect(flaky).toMatchObject({ isComplete: true, hasGaps: false });
    expect(flaky.repositories.map(({ id }) => id).sort()).toEqual([1, 2]);

    const isYoung = (query: string) => !query.includes('pushed:');
    const broken = await sweep(setup(repositories, (query) => (isYoung(query) ? failure() : undefined)).github);
    expect(broken.isComplete).toBe(false);
    expect(broken.repositories.map(({ id }) => id)).toEqual([2]);
  });

  describe('with an error next to the results', () => {
    const repositories = [
      { id: 1, stars: 60, createdAt: daysAgo(10) },
      { id: 2, stars: 60, createdAt: daysAgo(11) },
      { id: 3, stars: 100, createdAt: daysAgo(100) },
    ];
    /** Every page has its first repository replaced with null and an error. */
    const answerWith = async (type: string, query: string) => {
      const body = (await answerSearch(repositories, { query, after: null }).json()) as {
        data: { search: { nodes: unknown[] } };
      };
      if (query.includes('pushed:')) return Response.json(body);
      body.data.search.nodes[0] = null;
      const message =
        'Although you appear to have the correct authorization credentials, the `acme` organization has an IP allow ' +
        'list enabled, and your IP address is not permitted to access this resource.';
      const error = { type, path: ['search', 'nodes', 0], extensions: { saml_failure: false }, message };
      return Response.json({ ...body, errors: [error] });
    };
    const sweepWith = (type: string) =>
      sweep(
        new GitHubClient({
          token: 'token',
          fetch: (_, init) => {
            const { variables } = JSON.parse(init?.body as string) as { variables: { query: string } };
            return answerWith(type, variables.query);
          },
        })
      );

    it('only leaves out the repositories of an organization that refuses the address of the runner', async () => {
      const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
      const { repositories: swept, isComplete } = await sweepWith('FORBIDDEN');
      expect(info).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('`acme` organization'));
      info.mockRestore();
      expect(swept.map(({ id }) => id)).toEqual([2, 3]);
      expect(isComplete).toBe(true);
      expect(warnings).not.toHaveBeenCalled();
    });

    it('does not take a page cut short for a whole one', async () => {
      const { repositories: swept, isComplete } = await sweepWith('RESOURCE_LIMITS_EXCEEDED');
      expect(swept.map(({ id }) => id)).toEqual([3]);
      expect(isComplete).toBe(false);
      expect(warnings).toHaveBeenCalledWith(expect.stringContaining('RESOURCE_LIMITS_EXCEEDED at search.nodes.0'));
    });
  });

  describe('once at its end', () => {
    const young = Array.from({ length: 2_000 }, (_, index) => ({
      id: index + 1,
      stars: 60,
      createdAt: daysAgo((index + 0.5) * (30 / 2_000)),
    }));
    const failure = () => new Response('', { status: 502 });
    /** Slices that hold a repository of this age, but not the whole tier. */
    const holds = (query: string, ageDays: number) => {
      const [, from, to] = /created:(\S+?)\.\.(\S+)/.exec(query)!;
      const days = (Date.parse(to!) - Date.parse(from!)) / DAY_MS;
      return days < 29 && from! <= daysAgo(ageDays) && daysAgo(ageDays) <= to!;
    };

    it('is complete, but with gaps, without a slice that holds less than 5 % of the repositories', async () => {
      // A tier of its own, sliced because of its size.
      const old = Array.from({ length: 16_000 }, (_, index) => ({
        id: 10_000 + index,
        stars: 100,
        createdAt: daysAgo(31 + index * (148 / 16_000)),
      }));
      const { github } = setup([...young, ...old], (query) => (holds(query, 100) ? failure() : undefined));
      const { repositories, isComplete, hasGaps } = await sweep(github);
      expect(repositories.length).toBeLessThan(18_000);
      expect(repositories.length).toBeGreaterThan(17_100);
      expect(isComplete).toBe(true);
      expect(hasGaps).toBe(true);
    });

    it('is not complete without a slice that holds more, although nothing tells its size', async () => {
      const { github } = setup(young, (query) => (holds(query, 15) ? failure() : undefined));
      expect((await sweep(github)).isComplete).toBe(false);
      expect(warnings).toHaveBeenLastCalledWith(expect.stringMatching(/Sweep incomplete: 1\d{3} .* 2000/));
    });

    it('is complete although many repositories refuse to be read', async () => {
      const refuseSome = async (query: string, after: string | null) => {
        const { data } = (await answerSearch(young, { query, after }).json()) as {
          data: { search: { nodes: unknown[] } };
        };
        const errors = data.search.nodes.slice(0, 10).map((_, index) => {
          data.search.nodes[index] = null;
          return { type: 'FORBIDDEN', path: ['search', 'nodes', index], message: 'IP allow list enabled' };
        });
        return Response.json({ data, errors });
      };
      const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
      const github = new GitHubClient({
        token: 'token',
        fetch: (_, init) => {
          const { query, after } = (
            JSON.parse(init?.body as string) as { variables: { query: string; after: string | null } }
          ).variables;
          return refuseSome(query, after);
        },
      });
      const { repositories, isComplete } = await sweep(github);
      expect(repositories.length).toBeLessThan(2_000 * 0.95);
      expect(isComplete).toBe(true);
      info.mockRestore();
    });

    it('is not complete when interrupted, even with nearly every repository', async () => {
      const { github } = setup(young, (query) =>
        query.includes('pushed:<') ? new Response('secondary rate limit', { status: 403 }) : undefined
      );
      const { repositories, isComplete } = await sweep(github);
      expect(repositories).toHaveLength(2_000);
      expect(isComplete).toBe(false);
    });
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
    expect(await sweep(late.github, Date.now())).toEqual({ isComplete: false, hasGaps: true, repositories: [] });
    expect(late.queries).toEqual([]);
  });
});
