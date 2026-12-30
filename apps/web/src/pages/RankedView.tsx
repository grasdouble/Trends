import type { ReactNode } from 'react';
import { useMemo } from 'react';

import type { CollectedRepository, Filters, Ranked, UserState } from '@grasdouble/trends_core';
import { Alert, Button, Text } from '@grasdouble/lufa_design-system';
import { hasFilters, narrowView, onlySuspects, withoutSuspects } from '@grasdouble/trends_core';

import type { CurrentRepository } from '../data/current-repositories.ts';
import type { RepositoryActions } from '../repositories/repository-actions.ts';
import type { RepositoryCardProps } from '../repositories/RepositoryCard.tsx';
import type { ListLayout } from '../storage/storage.ts';
import type { EmptyStateProps } from '../ui/EmptyState.tsx';
import { starsDay } from '../data/current-repositories.ts';
import { formatCount, formatDateTime, formatInteger } from '../format.ts';
import { RemovalButton, SaveButton, ShareButton } from '../repositories/RepositoryActionButtons.tsx';
import { RepositoryCard } from '../repositories/RepositoryCard.tsx';
import { RepositoryList } from '../repositories/RepositoryList.tsx';
import { SwipeableRepository } from '../repositories/SwipeableRepository.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import styles from './RankedView.module.css';

export type RankedViewProps<T extends { repository: CollectedRepository }> = {
  /** The whole view in its order, **Suspect** repositories included. */
  items: readonly T[];
  /** Date-time of the data on display. */
  generatedAt: string;
  /** The past day on display; null for the latest. */
  day: string | null;
  isStale: boolean;
  /** More repositories are on their way. */
  isPartial: boolean;
  search: string;
  filters: Filters;
  /** Repositories of the latest data; undefined until it is loaded. */
  currentById: ReadonlyMap<number, CurrentRepository> | undefined;
  layout: ListLayout;
  userState: UserState;
  actions: RepositoryActions;
  suspectsOnly: boolean;
  onSuspectsOnlyChange: (suspectsOnly: boolean) => void;
  onFiltersChange: (filters: Filters) => void;
  /** Clears the search and the filters. */
  onNarrowingClear: () => void;
  /** Starts the list over from its first page when it changes. */
  listKey: string;
  /** Button next to the summary. */
  action?: ReactNode;
  /** What the card shows of the rank and of the measures of an item. */
  getMeasures: (item: Ranked<T>) => Pick<RepositoryCardProps, 'recommendation' | 'emerging'>;
  texts: {
    /** Accessible name of the list. */
    list: string;
    /** End of "Nothing in this view matches your search". */
    scope: string;
    /** Shown when the view has nothing at all. */
    empty: ReactNode;
    noSuspect: EmptyStateProps;
    onlySuspects: EmptyStateProps;
  };
};

/** A view of ranked repositories: hides the **Suspect** ones unless asked, and applies the search and the filters. */
export function RankedView<T extends { repository: CollectedRepository }>({
  items,
  generatedAt,
  day,
  isStale,
  isPartial,
  search,
  filters,
  currentById,
  layout,
  userState,
  actions,
  suspectsOnly,
  onSuspectsOnlyChange,
  onFiltersChange,
  onNarrowingClear,
  listKey,
  action,
  getMeasures,
  texts,
}: RankedViewProps<T>) {
  const { saved } = userState;
  const unsuspected = useMemo(() => withoutSuspects(items), [items]);
  const suspects = useMemo(() => onlySuspects(items), [items]);
  const matches = useMemo(() => narrowView(unsuspected, search, filters), [unsuspected, search, filters]);
  const suspectMatches = useMemo(() => narrowView(suspects, search, filters), [suspects, search, filters]);
  const shown = suspectsOnly ? suspectMatches : matches;
  const total = suspectsOnly ? suspects.length : unsuspected.length;
  const isSearching = search.trim() !== '';
  const isNarrowed = isSearching || hasFilters(filters);
  const savedIds = useMemo(() => new Set(saved.map(({ id }) => id)), [saved]);

  const countText = () => {
    // Out of the whole view: a short list must not pass for all there is.
    const matching = isNarrowed ? `${formatInteger(shown.length)} of ` : '';
    if (suspectsOnly) return `${matching}${formatCount(total, 'Suspect repository', 'Suspect repositories')} shown`;
    const hidden = suspectMatches.length > 0 ? `, ${formatInteger(suspectMatches.length)} Suspect hidden` : '';
    return matching + formatCount(total, 'repository', 'repositories') + hidden;
  };

  const emptyState = () => {
    if (total > 0 || (isNarrowed && suspects.length > 0)) {
      const criteria = [isSearching && 'search', hasFilters(filters) && 'filters'].filter(Boolean).join(' and ');
      return (
        <EmptyState
          title={suspectsOnly ? 'No Suspect repository matches' : 'No repository matches'}
          description={
            !suspectsOnly && suspectMatches.length > 0
              ? `Only Suspect repositories match your ${criteria}, and they are hidden. Show only Suspect repositories, or change your ${criteria}.`
              : `Nothing in this view matches your ${criteria}${texts.scope}.`
          }
          action={
            <Button appearance="outline" variant="neutral" onClick={onNarrowingClear}>
              Clear {criteria}
            </Button>
          }
        />
      );
    }
    if (suspectsOnly) return <EmptyState {...texts.noSuspect} />;
    return items.length === 0 ? texts.empty : <EmptyState {...texts.onlySuspects} />;
  };

  return (
    <>
      <Summary
        status={(suspectsOnly || items.length > 0) && countText()}
        generatedAt={generatedAt}
        isStale={isStale}
        isPartial={isPartial}
      >
        {(suspectsOnly || suspects.length > 0) && (
          <Button
            appearance="outline"
            variant="neutral"
            size="sm"
            iconLeft={suspectsOnly ? 'eye-off' : 'eye'}
            onClick={() => onSuspectsOnlyChange(!suspectsOnly)}
          >
            {suspectsOnly ? 'Back to all' : 'Show only Suspect'}
          </Button>
        )}
        {action}
      </Summary>
      {shown.length === 0 ? (
        emptyState()
      ) : (
        <RepositoryList
          key={listKey}
          label={texts.list}
          layout={layout}
          items={shown}
          getRepository={({ repository }) => repository}
        >
          {(item) => {
            const { repository } = item;
            const current = currentById?.get(repository.id);
            // Saved or dismissed from a past day, a repository keeps its latest known details.
            const target = current ?? repository;
            const isSuspect = [repository, target].some(({ flag }) => flag?.level === 'suspect');
            const isSaved = savedIds.has(repository.id);
            const savedOn = starsDay(current, generatedAt);
            return (
              <SwipeableRepository
                layout={layout}
                isSaved={isSaved}
                onSave={() => actions.saveWithUndo(target, savedOn)}
                onDismiss={() => actions.dismiss(target)}
              >
                <RepositoryCard
                  layout={layout}
                  repository={repository}
                  {...getMeasures(item)}
                  collectedAt={generatedAt}
                  day={day}
                  website={isSuspect ? undefined : current?.website}
                  filtering={{ filters, onChange: onFiltersChange }}
                >
                  <SaveButton repository={target} actions={actions} isSaved={isSaved} savedOn={savedOn} />
                  <RemovalButton iconLeft="eye-off" label="Dismiss" repository={target} onRemove={actions.dismiss} />
                  {!isSuspect && <ShareButton repository={target} actions={actions} />}
                </RepositoryCard>
              </SwipeableRepository>
            );
          }}
        </RepositoryList>
      )}
    </>
  );
}

export type SummaryProps = {
  /** How many repositories are shown. */
  status?: ReactNode;
  /** Date-time of the data on display. */
  generatedAt: string;
  isStale: boolean;
  isPartial: boolean;
  /** Buttons. */
  children: ReactNode;
};

export function Summary({ status, generatedAt, isStale, isPartial, children }: SummaryProps) {
  const date = <time dateTime={generatedAt}>{formatDateTime(new Date(generatedAt))}</time>;
  return (
    <div className={styles.summary}>
      <div className={styles.text}>
        {status && (
          <Text role="status" variant="caption" color="secondary">
            {status}
          </Text>
        )}
        {isStale ? (
          <Alert variant="warning">The data is more than 48 hours old: it was collected on {date}.</Alert>
        ) : (
          <Text variant="caption" color="secondary">
            Collected on {date}
            {isPartial && '. This list is not complete yet.'}
          </Text>
        )}
      </div>
      <div className={styles.buttons}>{children}</div>
    </div>
  );
}
