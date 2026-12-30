import type { Repository } from '@grasdouble/trends_core';

import type { CurrentRepository } from '../data/current-repositories.ts';
import type { RepositoryActions } from '../repositories/repository-actions.ts';
import type { ListLayout } from '../storage/storage.ts';
import { LayoutButton } from '../repositories/LayoutButton.tsx';
import { NotCollectedNote } from '../repositories/NotCollectedNote.tsx';
import { RemovalButton } from '../repositories/RepositoryActionButtons.tsx';
import { RepositoryCard } from '../repositories/RepositoryCard.tsx';
import { RepositoryList } from '../repositories/RepositoryList.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import { PageHeader } from './PageHeader.tsx';

export type DismissedPageProps = {
  dismissed: readonly Repository[];
  /** Undefined until the data is loaded. */
  currentById: ReadonlyMap<number, CurrentRepository> | undefined;
  /** Whether a repository that is not among them really left the data. */
  canTellMissing: boolean;
  /** Date-time of the current data. */
  collectedAt: string | undefined;
  layout: ListLayout;
  onLayoutChange: (layout: ListLayout) => void;
  actions: RepositoryActions;
};

export function DismissedPage({
  dismissed,
  currentById,
  canTellMissing,
  collectedAt,
  layout,
  onLayoutChange,
  actions,
}: DismissedPageProps) {
  return (
    <>
      <PageHeader
        title="Dismissed"
        description="These repositories never show up in the views again, unless you restore them."
        action={dismissed.length > 0 && <LayoutButton layout={layout} onChange={onLayoutChange} />}
      />
      {dismissed.length === 0 ? (
        <EmptyState
          title="Nothing dismissed"
          description="Dismiss a repository you are not interested in and it ends up here."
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
            const figuresAt = current?.collectedAt ?? collectedAt;
            const repository = current ?? snapshot;
            return (
              <RepositoryCard
                layout={layout}
                repository={repository}
                collectedAt={current && figuresAt}
                website={current?.website}
                note={canTellMissing && !current && <NotCollectedNote />}
              >
                <RemovalButton iconLeft="plus" label="Restore" repository={repository} onRemove={actions.restore} />
              </RepositoryCard>
            );
          }}
        </RepositoryList>
      )}
    </>
  );
}
