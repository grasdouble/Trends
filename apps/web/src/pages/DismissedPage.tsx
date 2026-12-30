import type { Repository, TrendingRepository } from '@grasdouble/trends_core';

import type { RepositoryActions } from '../repositories/repository-actions.ts';
import type { ListLayout } from '../storage/storage.ts';
import { LayoutButton } from '../repositories/LayoutButton.tsx';
import { NotCollectedNote } from '../repositories/NotCollectedNote.tsx';
import { ReadmeButton, RemovalButton } from '../repositories/RepositoryActionButtons.tsx';
import { RepositoryCard } from '../repositories/RepositoryCard.tsx';
import { RepositoryList } from '../repositories/RepositoryList.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import { PageHeader } from './PageHeader.tsx';

export type DismissedPageProps = {
  dismissed: readonly Repository[];
  /** Undefined until the data is loaded. */
  currentById: ReadonlyMap<number, TrendingRepository> | undefined;
  /** Date-time of the current data. */
  collectedAt: string | undefined;
  layout: ListLayout;
  onLayoutChange: (layout: ListLayout) => void;
  actions: RepositoryActions;
};

export function DismissedPage({
  dismissed,
  currentById,
  collectedAt,
  layout,
  onLayoutChange,
  actions,
}: DismissedPageProps) {
  return (
    <>
      <PageHeader
        title="Dismissed"
        description="These repositories are never recommended again, unless you restore them."
        action={dismissed.length > 0 && <LayoutButton layout={layout} onChange={onLayoutChange} />}
      />
      {dismissed.length === 0 ? (
        <EmptyState
          title="Nothing dismissed"
          description="Dismiss a trending repository you are not interested in and it ends up here."
        />
      ) : (
        <RepositoryList
          label="Dismissed repositories"
          layout={layout}
          items={dismissed}
          getRepository={(repository) => repository}
        >
          {(snapshot) => {
            const current = currentById?.get(snapshot.id);
            const repository = current ?? snapshot;
            return (
              <RepositoryCard
                layout={layout}
                repository={repository}
                collectedAt={current && collectedAt}
                website={current?.website}
                note={currentById && !current && <NotCollectedNote />}
              >
                <RemovalButton iconLeft="plus" label="Restore" repository={repository} onRemove={actions.restore} />
                {current && <ReadmeButton repository={current} actions={actions} />}
              </RepositoryCard>
            );
          }}
        </RepositoryList>
      )}
    </>
  );
}
