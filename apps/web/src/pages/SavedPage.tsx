import type { SavedRepository } from '@grasdouble/trends_core';
import { Badge, Text } from '@grasdouble/lufa_design-system';

import type { CurrentRepository } from '../data/current-repositories.ts';
import type { RepositoryActions } from '../repositories/repository-actions.ts';
import type { ListLayout } from '../storage/storage.ts';
import { LayoutButton } from '../repositories/LayoutButton.tsx';
import { NotCollectedNote } from '../repositories/NotCollectedNote.tsx';
import { RemovalButton } from '../repositories/RepositoryActionButtons.tsx';
import { RepositoryCard } from '../repositories/RepositoryCard.tsx';
import { RepositoryList } from '../repositories/RepositoryList.tsx';
import { StarsSinceSaved } from '../repositories/StarsSinceSaved.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import { PageHeader } from './PageHeader.tsx';
import styles from './SavedPage.module.css';

export type SavedPageProps = {
  saved: readonly SavedRepository[];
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

export function SavedPage({
  saved,
  currentById,
  canTellMissing,
  collectedAt,
  layout,
  onLayoutChange,
  actions,
}: SavedPageProps) {
  return (
    <>
      <PageHeader
        title="Saved"
        description="The repositories you keep, trending or not."
        action={saved.length > 0 && <LayoutButton layout={layout} onChange={onLayoutChange} />}
      />
      {saved.length === 0 ? (
        <EmptyState title="Nothing saved yet" description="Save a repository to find it here later." />
      ) : (
        <RepositoryList
          label="Saved repositories"
          layout={layout}
          items={saved}
          getRepository={(repository) => repository}
        >
          {(snapshot) => {
            const current = currentById?.get(snapshot.id);
            const figuresAt = current?.collectedAt ?? collectedAt;
            const change =
              current && figuresAt !== undefined ? (
                <StarsSinceSaved saved={snapshot} stars={current.stars} collectedAt={figuresAt} />
              ) : null;
            return (
              <RepositoryCard
                layout={layout}
                repository={current ?? snapshot}
                collectedAt={current && figuresAt}
                website={current?.website}
                note={
                  current ? (
                    <div className={styles.note}>
                      <Badge variant="success" size="sm">
                        {/* The data only holds Trending and Emerging ones. */}
                        {'trends' in current ? 'Trending now' : 'Emerging now'}
                      </Badge>
                      <Text variant="body-small">{change}</Text>
                    </div>
                  ) : (
                    canTellMissing && <NotCollectedNote />
                  )
                }
                rowNote={change}
              >
                <RemovalButton iconLeft="x" label="Remove" repository={snapshot} onRemove={actions.unsave} />
              </RepositoryCard>
            );
          }}
        </RepositoryList>
      )}
    </>
  );
}
