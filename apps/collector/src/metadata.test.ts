import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GitHubClient } from './github-client.ts';
import { fetchMetadata } from './metadata.ts';

const warnings = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
beforeEach(() => void warnings.mockClear());

const node = (id: string) => ({
  fullDatabaseId: id,
  nameWithOwner: `owner/${id}`,
  url: `https://github.com/owner/${id}`,
  description: null,
  stargazerCount: 1_000,
  isPrivate: false,
  isArchived: false,
  primaryLanguage: { name: 'Rust' },
  repositoryTopics: { nodes: [{ topic: { name: 'cli' } }] },
  createdAt: '2026-01-01T00:00:00Z',
  pushedAt: '2026-12-27T22:00:00Z',
  licenseInfo: { spdxId: 'MIT' },
  homepageUrl: 'https://example.com',
  forkCount: 100,
  hasIssuesEnabled: true,
  issues: { totalCount: 50 },
  pullRequests: { totalCount: 40 },
  watchers: { totalCount: 30 },
  latestRelease: { tagName: 'v1.2.0', publishedAt: '2026-12-20T22:00:00Z' },
  owner: {},
});

/** GitHub API running out of resources after `capacity` repositories: the next one is partial, the others are null. */
function limitedGitHub(capacity: number) {
  const batches: string[][] = [];
  const github = new GitHubClient({
    token: 'token',
    fetch: (_, init) => {
      const { ids } = (JSON.parse(init?.body as string) as { variables: { ids: string[] } }).variables;
      batches.push(ids);
      const errors = ids.slice(capacity).map((_id, index) => ({
        type: 'RESOURCE_LIMITS_EXCEEDED',
        message: 'Resource limits for this query exceeded.',
        path: ['nodes', capacity + index, index === 0 ? 'repositoryTopics' : 'nameWithOwner'],
      }));
      const nodes = ids.map((id, index) => {
        if (index < capacity) return node(id);
        return index === capacity ? { ...node(id), primaryLanguage: null, repositoryTopics: { nodes: null } } : null;
      });
      return Promise.resolve(Response.json({ data: { nodes }, errors }));
    },
  });
  return { github, batches };
}

const entries = Array.from({ length: 30 }, (_, index) => ({ id: index + 1, nodeId: String(index + 1) }));

it('reads again, in smaller batches, the repositories GitHub answered partially', async () => {
  const { github, batches } = limitedGitHub(4);
  const { repositories, ineligible } = await fetchMetadata(github, entries);
  expect([...repositories.keys()].sort((a, b) => a - b)).toEqual(entries.map(({ id }) => id));
  expect([...repositories.values()].every(({ language, topics }) => language === 'Rust' && topics[0] === 'cli')).toBe(
    true
  );
  expect(ineligible.size).toBe(0);
  // What was read is not requested again.
  expect(batches.slice(1).flat()).not.toContain('1');
  expect(warnings).not.toHaveBeenCalled();
});

it('reads the others when an organization refuses the address of the runner, without making its own ineligible', async () => {
  const github = new GitHubClient({
    token: 'token',
    fetch: () =>
      Promise.resolve(
        Response.json({
          data: { nodes: [null, node('2')] },
          errors: [{ type: 'FORBIDDEN', path: ['nodes', 0], message: 'IP allow list enabled' }],
        })
      ),
  });
  const { repositories, ineligible } = await fetchMetadata(github, entries.slice(0, 2));
  expect([...repositories.keys()]).toEqual([2]);
  expect(ineligible.size).toBe(0);
});

it('gives up on a repository that exceeds the limits on its own, without making it ineligible', async () => {
  const { github, batches } = limitedGitHub(0);
  const { repositories, ineligible } = await fetchMetadata(github, entries.slice(0, 2));
  expect(batches).toEqual([['1', '2'], ['1'], ['2']]);
  expect(repositories.size + ineligible.size).toBe(0);
  expect(warnings).toHaveBeenCalledTimes(2);
});

describe('details', () => {
  const read = async (overrides: object, errors: object[] = []) => {
    const github = new GitHubClient({
      token: 'token',
      fetch: () => Promise.resolve(Response.json({ data: { nodes: [{ ...node('1'), ...overrides }] }, errors })),
    });
    const { repositories } = await fetchMetadata(github, entries.slice(0, 1));
    return repositories.get(1);
  };

  it('are days, a license and a website', async () => {
    expect(await read({})).toMatchObject({
      createdOn: '2026-01-01',
      pushedOn: '2026-12-27',
      license: 'MIT',
      website: 'https://example.com',
    });
  });

  it.each([
    ['none', null, null],
    ['one GitHub does not recognize', { spdxId: 'NOASSERTION' }, 'Other'],
    ['one without identifier', { spdxId: null }, 'Other'],
  ])('tell apart licenses: %s', async (_, licenseInfo, expected) => {
    expect(await read({ licenseInfo })).toHaveProperty('license', expected);
  });

  it('do not claim that there is no license when it could not be read', async () => {
    const error = { type: 'SERVICE_UNAVAILABLE', message: 'Timeout', path: ['nodes', 0, 'licenseInfo'] };
    expect(await read({ licenseInfo: null }, [error])).not.toHaveProperty('license');
  });

  it('are the counters and the latest release', async () => {
    expect(await read({})).toMatchObject({
      forks: 100,
      issues: 50,
      pullRequests: 40,
      watchers: 30,
      latestRelease: { tag: 'v1.2.0', publishedOn: '2026-12-20' },
    });
  });

  it('tell apart disabled issues, no release and a release that could not be read', async () => {
    expect(await read({ hasIssuesEnabled: false, latestRelease: null })).toMatchObject({
      issues: null,
      latestRelease: null,
    });
    const error = { type: 'SERVICE_UNAVAILABLE', message: 'Timeout', path: ['nodes', 0, 'latestRelease'] };
    const unread = await read({ latestRelease: null }, [error]);
    expect(unread).not.toHaveProperty('latestRelease');
    expect(unread).toHaveProperty('license', 'MIT');
  });

  it('leave out the push of an empty repository and what is not a web address', async () => {
    for (const homepageUrl of [null, '', 'example.com', 'javascript:alert(1)']) {
      const repository = await read({ homepageUrl, pushedAt: null });
      expect(repository).toBeDefined();
      expect(repository).not.toHaveProperty('website');
      expect(repository).not.toHaveProperty('pushedOn');
    }
  });
});
