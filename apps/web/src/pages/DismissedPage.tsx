import type { Repository } from '@grasdouble/trends_core';

import type { RepositoryActions } from '../repositories/repository-actions.ts';
import { ReadmeButton, RemovalButton } from '../repositories/RepositoryActionButtons.tsx';
import { RepositoryCard } from '../repositories/RepositoryCard.tsx';
import { RepositoryList } from '../repositories/RepositoryList.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import { PageHeader } from './PageHeader.tsx';

export type DismissedPageProps = {
  dismissed: readonly Repository[];
  actions: RepositoryActions;
};

export function DismissedPage({ dismissed, actions }: DismissedPageProps) {
  return (
    <>
      <PageHeader
        title="Dismissed"
        description="These repositories are never recommended again, unless you restore them."
      />
      {dismissed.length === 0 ? (
        <EmptyState
          title="Nothing dismissed"
          description="Dismiss a trending repository you are not interested in and it ends up here."
        />
      ) : (
        <RepositoryList label="Dismissed repositories" items={dismissed} getRepository={(repository) => repository}>
          {(repository) => (
            <RepositoryCard repository={repository}>
              <RemovalButton iconLeft="plus" label="Restore" repository={repository} onRemove={actions.restore} />
              <ReadmeButton repository={repository} actions={actions} />
            </RepositoryCard>
          )}
        </RepositoryList>
      )}
    </>
  );
}
