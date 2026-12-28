import type { GitHubClient } from './github-client.ts';
import type { Candidate } from './pool.ts';
import { errorMessage, warn } from './log.ts';

type SearchQuery = { qualifiers: string; sort: 'stars' | 'updated'; count: number };

/**
 * Search cannot sort by stars gained, so these queries rely on two proxies, ordered by observed yield (share of
 * results trending in at least one window, sampled on 40 results per query in December 2026):
 *
 * - Young repositories with many stars necessarily gained them recently. The star floor grows with the age (yield above
 *   95 %). In the first week, repositories without any fork are left out: a single batch of similar ones can otherwise
 *   fill the results.
 * - For established repositories total stars say little, but GitHub refreshes the `updated` date when a repository is
 *   starred or pushed to: sorting on it surfaces active ones, and different ones every day, which the retained pool then
 *   accumulates. The yield falls with size (95 % above 20k stars, 65 % above 5k, 30 % above 1k, under 10 % below), hence
 *   the smaller share given to small repositories.
 *
 * Together they discover at most 650 repositories, which leaves room for retained ones in the pool.
 */
export function searchQueries(now: Date): SearchQuery[] {
  const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10);
  const established = `pushed:>=${daysAgo(2)} created:<${daysAgo(180)}`;
  return [
    { qualifiers: `created:>=${daysAgo(7)} stars:>=50 forks:>0`, sort: 'stars', count: 100 },
    { qualifiers: `created:${daysAgo(30)}..${daysAgo(8)} stars:>=100`, sort: 'stars', count: 100 },
    { qualifiers: `created:${daysAgo(180)}..${daysAgo(31)} stars:>=300`, sort: 'stars', count: 100 },
    { qualifiers: `${established} stars:>20000`, sort: 'updated', count: 100 },
    { qualifiers: `${established} stars:5000..20000`, sort: 'updated', count: 100 },
    { qualifiers: `${established} stars:1000..4999`, sort: 'updated', count: 100 },
    { qualifiers: `${established} stars:300..999`, sort: 'updated', count: 50 },
  ];
}

type SearchResponse = { items: { id: number; node_id: string }[] };

/** Runs the searches one by one; a failing one is skipped. May return the same repository several times. */
export async function searchCandidates(github: GitHubClient, limit: number, now: Date): Promise<Candidate[]> {
  const candidates: Candidate[] = [];
  for (const { qualifiers, sort, count } of searchQueries(now)) {
    const parameters = new URLSearchParams({
      q: `${qualifiers} is:public archived:false`,
      sort,
      order: 'desc',
      per_page: String(Math.min(count, limit)),
    });
    try {
      const { items } = await github.get<SearchResponse>(`/search/repositories?${parameters.toString()}`);
      for (const { id, node_id: nodeId } of items) candidates.push({ id, nodeId });
    } catch (error) {
      warn(`Search "${qualifiers}" skipped: ${errorMessage(error)}`);
    }
  }
  return candidates;
}

/** Resolves full names in a single request; names that no longer exist are left out. */
export async function resolveNames(github: GitHubClient, fullNames: readonly string[]): Promise<Candidate[]> {
  const fields = fullNames.map((fullName, index) => {
    const [owner, name] = fullName.split('/');
    return `r${index}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) { id fullDatabaseId }`;
  });
  const { data } = await github.graphql<Record<string, { id: string; fullDatabaseId: string } | null>>(
    `query { ${fields.join(' ')} }`
  );
  return Object.values(data ?? {}).flatMap((node) =>
    node ? [{ id: Number(node.fullDatabaseId), nodeId: node.id }] : []
  );
}
