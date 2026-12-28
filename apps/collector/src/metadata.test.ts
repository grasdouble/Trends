import { beforeEach, expect, it, vi } from 'vitest';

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
  forkCount: 100,
  hasIssuesEnabled: true,
  issues: { totalCount: 50 },
  pullRequests: { totalCount: 50 },
  watchers: { totalCount: 50 },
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

it('gives up on a repository that exceeds the limits on its own, without making it ineligible', async () => {
  const { github, batches } = limitedGitHub(0);
  const { repositories, ineligible } = await fetchMetadata(github, entries.slice(0, 2));
  expect(batches).toEqual([['1', '2'], ['1'], ['2']]);
  expect(repositories.size + ineligible.size).toBe(0);
  expect(warnings).toHaveBeenCalledTimes(2);
});
