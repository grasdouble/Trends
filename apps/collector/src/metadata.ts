import type { MeasuredRepository } from '@grasdouble/trends_core';
import { computeFlag, isWebUrl } from '@grasdouble/trends_core';

import type { GitHubClient, GraphQLResult } from './github-client.ts';
import { errorMessage, warn } from './log.ts';

/** The counters are expensive: batches of 100 exceed the resources GitHub grants to a query. */
const BATCH_SIZE = 25;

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
      createdAt
      pushedAt
      licenseInfo { spdxId }
      homepageUrl
      forkCount
      hasIssuesEnabled
      issues { totalCount }
      pullRequests { totalCount }
      watchers { totalCount }
      latestRelease { tagName publishedAt }
      owner { ... on User { createdAt } }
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
  createdAt: string;
  /** Null for an empty repository. */
  pushedAt: string | null;
  /** `NOASSERTION` for a license that GitHub does not recognize. */
  licenseInfo: { spdxId: string | null } | null;
  /** Whatever the owner typed. */
  homepageUrl: string | null;
  forkCount: number;
  hasIssuesEnabled: boolean;
  issues: { totalCount: number };
  pullRequests: { totalCount: number };
  watchers: { totalCount: number };
  /** Neither a draft nor a pre-release. */
  latestRelease: { tagName: string; publishedAt: string | null } | null;
  /** Empty for an organization. */
  owner: { createdAt?: string };
};

export type Metadata = {
  /** By numeric id. */
  repositories: Map<number, MeasuredRepository['repository']>;
  /** Numeric ids of the repositories that are deleted, private or archived. */
  ineligible: Set<number>;
};

type Entry = { id: number; nodeId: string };

/** Repositories in neither collection could not be read in this run. */
export async function fetchMetadata(github: GitHubClient, entries: readonly Entry[]): Promise<Metadata> {
  const metadata: Metadata = { repositories: new Map(), ineligible: new Set() };
  const batches: (readonly Entry[])[] = [];
  for (let start = 0; start < entries.length; start += BATCH_SIZE)
    batches.push(entries.slice(start, start + BATCH_SIZE));

  for (let batch = batches.shift(); batch; batch = batches.shift()) {
    try {
      const { data, errors = [] } = await github.graphql<{ nodes: (RepositoryNode | null)[] }>(QUERY, {
        ids: batch.map(({ nodeId }) => nodeId),
      });
      const missing = indexesOf(errors, 'NOT_FOUND');
      // Their nodes are incomplete, even when present.
      const unread = indexesOf(errors, 'RESOURCE_LIMITS_EXCEEDED');
      // After an error, null does not mean that there is no license nor release.
      const failedFields = new Set(errors.map(({ path }) => `${path?.[1]} ${path?.[2]}`));
      for (const [index, { id }] of batch.entries()) {
        if (unread.has(index)) continue;
        const node = data?.nodes[index];
        if (node && !node.isPrivate && !node.isArchived) {
          const repository = toRepository(node);
          if (failedFields.has(`${index} licenseInfo`)) delete repository.license;
          if (failedFields.has(`${index} latestRelease`)) delete repository.latestRelease;
          metadata.repositories.set(id, repository);
        } else if (node || missing.has(index)) metadata.ineligible.add(id);
      }

      const retried = batch.filter((_, index) => unread.has(index));
      if (batch.length === 1 && retried.length === 1) {
        warn('Metadata of 1 repository skipped: it exceeds the resource limits on its own');
      } else if (retried.length > 0) {
        const half = Math.ceil(retried.length / 2);
        batches.push(...[retried.slice(0, half), retried.slice(half)].filter(({ length }) => length > 0));
      }
    } catch (error) {
      warn(`Metadata of ${batch.length} repositories skipped: ${errorMessage(error)}`);
    }
  }
  return metadata;
}

/** Indexes of the nodes that have an error of this type, on themselves or on any of their fields. */
function indexesOf(errors: NonNullable<GraphQLResult<unknown>['errors']>, errorType: string): Set<unknown> {
  return new Set(errors.filter(({ type }) => type === errorType).map(({ path }) => path?.[1]));
}

function toRepository(node: RepositoryNode): MeasuredRepository['repository'] {
  const { latestRelease } = node;
  const flag = computeFlag({
    stars: node.stargazerCount,
    forks: node.forkCount,
    contributions: node.hasIssuesEnabled ? node.issues.totalCount + node.pullRequests.totalCount : null,
    watchers: node.watchers.totalCount,
    createdAt: node.createdAt,
    ownerCreatedAt: node.owner.createdAt ?? null,
  });
  const website = node.homepageUrl?.trim();
  const spdxId = node.licenseInfo?.spdxId ?? 'NOASSERTION';
  return {
    id: Number(node.fullDatabaseId),
    fullName: node.nameWithOwner,
    url: node.url,
    description: node.description,
    language: node.primaryLanguage?.name ?? null,
    topics: node.repositoryTopics.nodes.map(({ topic }) => topic.name),
    stars: node.stargazerCount,
    createdOn: node.createdAt.slice(0, 10),
    ...(node.pushedAt && { pushedOn: node.pushedAt.slice(0, 10) }),
    license: node.licenseInfo && (spdxId === 'NOASSERTION' ? 'Other' : spdxId),
    ...(website && isWebUrl(website) && { website }),
    forks: node.forkCount,
    issues: node.hasIssuesEnabled ? node.issues.totalCount : null,
    pullRequests: node.pullRequests.totalCount,
    watchers: node.watchers.totalCount,
    latestRelease: latestRelease && {
      tag: latestRelease.tagName,
      ...(latestRelease.publishedAt && { publishedOn: latestRelease.publishedAt.slice(0, 10) }),
    },
    ...(flag && { flag }),
  };
}
