import type { Repository } from '@grasdouble/trends_core';

import type { GitHubClient } from './github-client.ts';
import { errorMessage, warn } from './log.ts';

const BATCH_SIZE = 100;

const QUERY = `query ($ids: [ID!]!) {
  nodes(ids: $ids) {
    ... on Repository {
      fullDatabaseId
      nameWithOwner
      url
      description
      stargazerCount
      isPrivate
      isArchived
      primaryLanguage { name }
      repositoryTopics(first: 20) { nodes { topic { name } } }
    }
  }
}`;

type RepositoryNode = {
  fullDatabaseId: string;
  nameWithOwner: string;
  url: string;
  description: string | null;
  stargazerCount: number;
  isPrivate: boolean;
  isArchived: boolean;
  primaryLanguage: { name: string } | null;
  repositoryTopics: { nodes: { topic: { name: string } }[] };
};

export type Metadata = {
  /** By numeric id. */
  repositories: Map<number, Repository>;
  /** Numeric ids of the repositories that are deleted, private or archived. */
  ineligible: Set<number>;
};

/** Repositories in neither collection could not be read in this run. */
export async function fetchMetadata(
  github: GitHubClient,
  entries: readonly { id: number; nodeId: string }[]
): Promise<Metadata> {
  const metadata: Metadata = { repositories: new Map(), ineligible: new Set() };
  for (let start = 0; start < entries.length; start += BATCH_SIZE) {
    const batch = entries.slice(start, start + BATCH_SIZE);
    try {
      const { data, errors } = await github.graphql<{ nodes: (RepositoryNode | null)[] }>(QUERY, {
        ids: batch.map(({ nodeId }) => nodeId),
      });
      const missing = new Set(errors?.filter(({ type }) => type === 'NOT_FOUND').map(({ path }) => path?.[1]));
      for (const [index, { id }] of batch.entries()) {
        const node = data?.nodes[index];
        if (node && !node.isPrivate && !node.isArchived) metadata.repositories.set(id, toRepository(node));
        else if (node || missing.has(index)) metadata.ineligible.add(id);
      }
    } catch (error) {
      warn(`Metadata of ${batch.length} repositories skipped: ${errorMessage(error)}`);
    }
  }
  return metadata;
}

function toRepository(node: RepositoryNode): Repository {
  return {
    id: Number(node.fullDatabaseId),
    fullName: node.nameWithOwner,
    url: node.url,
    description: node.description,
    language: node.primaryLanguage?.name ?? null,
    topics: node.repositoryTopics.nodes.map(({ topic }) => topic.name),
    stars: node.stargazerCount,
  };
}
