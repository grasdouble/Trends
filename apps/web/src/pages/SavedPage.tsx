import type { Repository, TrendingRepository } from '@grasdouble/trends_core';
import { Badge } from '@grasdouble/lufa_design-system';

import type { RepositoryActions } from '../repositories/repository-actions.ts';
import { NotCollectedNote } from '../repositories/NotCollectedNote.tsx';
import { ReadmeButton, RemovalButton } from '../repositories/RepositoryActionButtons.tsx';
import { RepositoryCard } from '../repositories/RepositoryCard.tsx';
import { RepositoryList } from '../repositories/RepositoryList.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import { PageHeader } from './PageHeader.tsx';

export type SavedPageProps = {
  saved: readonly Repository[];
  /** Undefined until the data is loaded. */
  currentById: ReadonlyMap<number, TrendingRepository> | undefined;
  /** Date-time of the current data. */
  collectedAt: string | undefined;
  actions: RepositoryActions;
};

export function SavedPage({ saved, currentById, collectedAt, actions }: SavedPageProps) {
  return (
    <>
      <PageHeader title="Saved" description="The repositories you keep, trending or not." />
      {saved.length === 0 ? (
        <EmptyState title="Nothing saved yet" description="Save a trending repository to find it here later." />
      ) : (
        <RepositoryList label="Saved repositories" items={saved} getRepository={(repository) => repository}>
          {(snapshot) => {
            const current = currentById?.get(snapshot.id);
            return (
              <RepositoryCard
                repository={current ?? snapshot}
                collectedAt={current && collectedAt}
                website={current?.website}
                note={
                  current ? (
                    <div>
                      <Badge variant="success" size="sm">
                        Trending now
                      </Badge>
                    </div>
                  ) : (
                    currentById && <NotCollectedNote />
                  )
                }
              >
                <RemovalButton iconLeft="x" label="Remove" repository={snapshot} onRemove={actions.unsave} />
                {current && <ReadmeButton repository={current} actions={actions} />}
              </RepositoryCard>
            );
          }}
        </RepositoryList>
      )}
    </>
  );
}
