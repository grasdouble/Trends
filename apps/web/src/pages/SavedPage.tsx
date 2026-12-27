import type { Repository, TrendingRepository } from '@grasdouble/trends_core';
import { Badge, Text } from '@grasdouble/lufa_design-system';

import type { RepositoryActions } from '../repositories/repository-actions.ts';
import { ReadmeButton, RemovalButton } from '../repositories/RepositoryActionButtons.tsx';
import { RepositoryCard } from '../repositories/RepositoryCard.tsx';
import { RepositoryList } from '../repositories/RepositoryList.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import { PageHeader } from './PageHeader.tsx';

export type SavedPageProps = {
  saved: readonly Repository[];
  /** Undefined until the data is loaded. */
  trending: readonly TrendingRepository[] | undefined;
  actions: RepositoryActions;
};

export function SavedPage({ saved, trending, actions }: SavedPageProps) {
  const trendingById = new Map(trending?.map((repository) => [repository.id, repository]));
  return (
    <>
      <PageHeader title="Saved" description="The repositories you keep, trending or not." />
      {saved.length === 0 ? (
        <EmptyState title="Nothing saved yet" description="Save a trending repository to find it here later." />
      ) : (
        <RepositoryList label="Saved repositories" items={saved} getRepository={(repository) => repository}>
          {(snapshot) => {
            const current = trendingById.get(snapshot.id);
            return (
              <RepositoryCard
                repository={current ?? snapshot}
                note={
                  current ? (
                    <div>
                      <Badge variant="success" size="sm">
                        Trending now
                      </Badge>
                    </div>
                  ) : (
                    trending && (
                      <Text variant="caption" color="secondary">
                        No longer trending: shown as it was when you saved it.
                      </Text>
                    )
                  )
                }
              >
                <RemovalButton iconLeft="x" label="Remove" repository={snapshot} onRemove={actions.unsave} />
                <ReadmeButton repository={current ?? snapshot} actions={actions} />
              </RepositoryCard>
            );
          }}
        </RepositoryList>
      )}
    </>
  );
}
