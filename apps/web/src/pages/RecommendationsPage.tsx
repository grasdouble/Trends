import { useCallback, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import type { Filters, TrendingRepository, TrendsData, TrendWindow, UserState } from '@grasdouble/trends_core';
import { Alert, Button, Text, VisuallyHidden } from '@grasdouble/lufa_design-system';
import {
  createRankComparer,
  hasFilters,
  hasTastes,
  narrowRecommendations,
  NO_FILTERS,
  onlySuspects,
  selectAll,
  selectForYou,
  TREND_WINDOWS,
  withoutSuspects,
} from '@grasdouble/trends_core';

import type { PastDay } from '../data/usePastDay.ts';
import type { TrendsDataState } from '../data/useTrendsData.ts';
import type { RepositoryActions } from '../repositories/repository-actions.ts';
import type { TrendingQuery, View } from '../routing.ts';
import type { ListLayout } from '../storage/storage.ts';
import type { ProfileFilterHandler } from './filter-profile-actions.ts';
import { formatCount, formatDateTime, formatDay, formatInteger, WINDOW_LABELS } from '../format.ts';
import { InstallHint } from '../install/InstallHint.tsx';
import { LayoutButton } from '../repositories/LayoutButton.tsx';
import { ReadmeButton, RemovalButton, SaveButton, ShareButton } from '../repositories/RepositoryActionButtons.tsx';
import { RepositoryCard } from '../repositories/RepositoryCard.tsx';
import { RepositoryList } from '../repositories/RepositoryList.tsx';
import { SwipeableRepository } from '../repositories/SwipeableRepository.tsx';
import { routeHref, trendingHref } from '../routing.ts';
import { EmptyState } from '../ui/EmptyState.tsx';
import { SegmentedControl } from '../ui/SegmentedControl.tsx';
import { ShareIcon } from '../ui/ShareIcon.tsx';
import { Tabs } from '../ui/Tabs.tsx';
import { ActiveFilters } from './ActiveFilters.tsx';
import { DayPicker } from './DayPicker.tsx';
import styles from './RecommendationsPage.module.css';
import { SearchField } from './SearchField.tsx';

/** What to change on the page; the rest stays. */
export type TrendingChange = Partial<TrendingQuery> & { view?: View };

const VIEWS = [
  { value: 'for-you', label: 'For you' },
  { value: 'all', label: 'All' },
] as const;

const WINDOW_OPTIONS = TREND_WINDOWS.map((value) => ({ value, label: WINDOW_LABELS[value] }));

export type RecommendationsPageProps = {
  view: View;
  window: TrendWindow;
  search: string;
  filters: Filters;
  /** Link to the page with changes. */
  hrefWith: (change: TrendingChange) => string;
  onChange: (change: TrendingChange) => void;
  /** Called for each keystroke. */
  onSearchChange: (search: string) => void;
  /** The latest data. */
  trends: TrendsDataState;
  /** Repositories of the latest data; undefined until it is loaded. */
  currentById: ReadonlyMap<number, TrendingRepository> | undefined;
  /** Most recent first; empty without history. */
  pastDays: readonly string[];
  /** The past day on display; `null` for the latest. */
  pastDay: PastDay | null;
  /** The closest published day before the one on display; `null` when there is none or it is too early to load it. */
  previousDay: PastDay | null;
  /** A past day is asked for, but the published days are not known yet. */
  isDayPending: boolean;
  /** The past day asked for when it is not published: the latest one is on display instead. */
  unavailableDay: string | null;
  onUnavailableDayClose: () => void;
  onReload: () => void;
  onRefresh: () => void;
  isRefreshing: boolean;
  /** Shares the address of the page on screen. */
  onShareView: (url: string) => void;
  layout: ListLayout;
  onLayoutChange: (layout: ListLayout) => void;
  userState: UserState;
  actions: RepositoryActions;
  /** Changes the **Profile** from an active filter. */
  onProfileChange: ProfileFilterHandler;
};

export function RecommendationsPage(props: RecommendationsPageProps) {
  const { view, window, search, filters, onChange, onSearchChange, trends, pastDays, pastDay } = props;
  const { isDayPending, unavailableDay, onUnavailableDayClose, onReload, onRefresh, isRefreshing } = props;
  const { onShareView, layout, onLayoutChange, userState, onProfileChange } = props;
  const [suspectsOnly, setSuspectsOnly] = useState(false);
  const [isSearchOpened, setIsSearchOpened] = useState(false);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const searchButtonRef = useRef<HTMLButtonElement>(null);
  const searchFieldRef = useRef<HTMLInputElement>(null);

  // A search coming from a link or from the history shows its field too.
  const isSearchOpen = isSearchOpened || search !== '';
  const ranking =
    isDayPending && trends.status === 'ready' ? { status: 'loading' as const } : (pastDay?.ranking ?? trends);

  const openSearch = () => {
    // iOS only shows the keyboard when the field gets the focus during the tap.
    flushSync(() => setIsSearchOpened(true));
    searchFieldRef.current?.focus();
  };

  /** Closing clears: a search must not go on unseen. */
  const closeSearch = () => {
    setIsSearchOpened(false);
    if (search !== '') onSearchChange('');
    searchButtonRef.current?.focus();
  };

  const clearNarrowing = () => {
    setIsSearchOpened(false);
    onChange({ search: '', filters: NO_FILTERS });
    focusMain();
  };

  const changeFiltersFromCard = (newFilters: Filters) => {
    const button = document.activeElement;
    flushSync(() => onChange({ filters: newFilters }));
    // The card can be further down than what the list renders.
    if (!button?.isConnected) focusMain();
    // Shows the filters and the best ranked matches, rather than whatever is now at this scroll position.
    if (toolbarRef.current && toolbarRef.current.getBoundingClientRect().top < 0) toolbarRef.current.scrollIntoView();
  };
  return (
    <>
      <InstallHint />
      <VisuallyHidden as="h1">Trending repositories</VisuallyHidden>
      <Tabs
        label="View"
        tabs={VIEWS}
        value={view}
        onChange={(newView) => onChange({ view: newView })}
        trailing={
          <div className={styles.actions}>
            <Button
              ref={searchButtonRef}
              appearance="ghost"
              variant="neutral"
              size="sm"
              iconLeft="search"
              className={styles.smallButton}
              title="Search"
              aria-label="Search"
              aria-expanded={isSearchOpen}
              onClick={isSearchOpen ? closeSearch : openSearch}
            />
            <LayoutButton layout={layout} onChange={onLayoutChange} />
            <Button
              appearance="ghost"
              variant="neutral"
              size="sm"
              className={styles.smallButton}
              title="Share view"
              aria-label="Share view"
              // Built from what is on screen: the address can lag behind it, and a plain #/ holds none of it.
              onClick={() =>
                onShareView(
                  `${location.origin}${location.pathname}${trendingHref(view, { window, day: pastDay?.day ?? null, search, filters })}`
                )
              }
            >
              <ShareIcon />
            </Button>
          </div>
        }
      >
        <div ref={toolbarRef} className={styles.toolbar}>
          <SegmentedControl
            label="Window"
            options={WINDOW_OPTIONS}
            value={window}
            onChange={(newWindow) => onChange({ window: newWindow })}
          />
          {trends.status === 'ready' && (
            <div className={styles.data}>
              {pastDays.length > 0 && (
                <DayPicker
                  latestDay={trends.data.generatedAt.slice(0, 10)}
                  pastDays={pastDays}
                  value={pastDay?.day ?? null}
                  onChange={(day) => onChange({ day })}
                />
              )}
              {/* Not disabled while refreshing: that would drop the keyboard focus. */}
              <Button
                appearance="outline"
                variant="neutral"
                size="sm"
                className={styles.smallButton}
                aria-disabled={isRefreshing}
                onClick={onRefresh}
              >
                {isRefreshing ? 'Refreshing…' : 'Refresh'}
              </Button>
            </div>
          )}
          {isSearchOpen && (
            <SearchField
              ref={searchFieldRef}
              value={search}
              onChange={(newSearch) => {
                // Emptying the field must not take it away.
                setIsSearchOpened(true);
                onSearchChange(newSearch);
              }}
              onClose={closeSearch}
            />
          )}
          {hasFilters(filters) && (
            <ActiveFilters
              filters={filters}
              onChange={(newFilters) => onChange({ filters: newFilters })}
              profile={userState.profile}
              onProfileChange={onProfileChange}
            />
          )}
          {window === '24h' && (
            <Text variant="body-small" color="secondary" className={styles.wide}>
              24h is the last complete GitHub day before the collection.
            </Text>
          )}
          {pastDay && (
            <Alert className={`${styles.wide} ${styles.pastDay}`}>
              <span>Past day: {formatDay(pastDay.day)}</span>
              <Button appearance="ghost" variant="info" size="sm" onClick={() => onChange({ day: null })}>
                Back to latest
              </Button>
            </Alert>
          )}
          {unavailableDay !== null && (
            <Alert variant="warning" className={`${styles.wide} ${styles.pastDay}`}>
              <span className={styles.notice}>
                The ranking of {formatDay(unavailableDay)} is not available. This is the latest one.
              </span>
              <Button
                appearance="ghost"
                variant="neutral"
                size="sm"
                iconLeft="x"
                aria-label="Close this notice"
                onClick={() => {
                  onUnavailableDayClose();
                  focusMain();
                }}
              />
            </Alert>
          )}
        </div>
        {ranking.status === 'ready' ? (
          <Recommendations
            {...props}
            data={ranking.data}
            isStale={!pastDay && trends.status === 'ready' && trends.isStale}
            suspectsOnly={suspectsOnly}
            onSuspectsOnlyChange={setSuspectsOnly}
            onFiltersChange={changeFiltersFromCard}
            onNarrowingClear={clearNarrowing}
          />
        ) : pastDay ? (
          <PastDayStatus status={ranking.status} onRetry={pastDay.retry} />
        ) : (
          <TrendsStatus status={ranking.status} onReload={onReload} />
        )}
      </Tabs>
    </>
  );
}

/** For a control that takes itself away. */
function focusMain() {
  document.querySelector('main')?.focus({ preventScroll: true });
}

function DataDate({ generatedAt, isStale }: { generatedAt: string; isStale: boolean }) {
  const date = <time dateTime={generatedAt}>{formatDateTime(new Date(generatedAt))}</time>;
  return isStale ? (
    <Alert variant="warning">The data is more than 48 hours old: it was collected on {date}.</Alert>
  ) : (
    <Text variant="caption" color="secondary">
      Collected on {date}
    </Text>
  );
}

function PastDayStatus({ status, onRetry }: { status: 'loading' | 'missing' | 'error'; onRetry: () => void }) {
  if (status === 'loading') return <Loading />;
  return (
    <EmptyState
      title={status === 'missing' ? 'This day is not available' : 'This day could not be loaded'}
      description={
        status === 'missing'
          ? 'Its ranking is no longer published. Choose another day or go back to the latest.'
          : 'Check your connection and try again, or go back to the latest.'
      }
      action={
        <Button appearance="outline" variant="neutral" onClick={onRetry}>
          Try again
        </Button>
      }
    />
  );
}

function Loading() {
  return (
    <Text role="status" color="secondary" align="center">
      Loading the trending repositories…
    </Text>
  );
}

function TrendsStatus({ status, onReload }: { status: 'loading' | 'missing' | 'error'; onReload: () => void }) {
  if (status === 'loading') return <Loading />;
  const reloadButton = (
    <Button appearance="outline" variant="neutral" onClick={onReload}>
      Try again
    </Button>
  );
  return status === 'missing' ? (
    <EmptyState
      title="No data yet"
      description="The trending repositories have not been collected yet. They are collected regularly: come back soon."
      action={reloadButton}
    />
  ) : (
    <EmptyState
      title="The data could not be loaded"
      description="Check your connection and try again. Your profile and your saved repositories are not affected."
      action={reloadButton}
    />
  );
}

function Recommendations({
  view,
  window,
  search,
  filters,
  hrefWith,
  data,
  isStale,
  currentById,
  previousDay,
  layout,
  userState,
  actions,
  suspectsOnly,
  onSuspectsOnlyChange,
  onFiltersChange,
  onNarrowingClear,
}: Pick<
  RecommendationsPageProps,
  | 'view'
  | 'window'
  | 'search'
  | 'filters'
  | 'hrefWith'
  | 'currentById'
  | 'previousDay'
  | 'layout'
  | 'userState'
  | 'actions'
> & {
  data: TrendsData;
  isStale: boolean;
  suspectsOnly: boolean;
  onSuspectsOnlyChange: (suspectsOnly: boolean) => void;
  onFiltersChange: (filters: Filters) => void;
  /** Clears the search and the filters. */
  onNarrowingClear: () => void;
}) {
  const { generatedAt, repositories } = data;
  const { profile, saved, dismissed } = userState;
  const select = useCallback(
    (from: readonly TrendingRepository[]) =>
      (view === 'all' ? selectAll : selectForYou)(from, window, { profile, dismissed }),
    [view, window, profile, dismissed]
  );
  const all = useMemo(() => select(repositories), [select, repositories]);
  const unsuspected = useMemo(() => withoutSuspects(all), [all]);
  const suspects = useMemo(() => onlySuspects(all), [all]);
  const matches = useMemo(() => narrowRecommendations(unsuspected, search, filters), [unsuspected, search, filters]);
  const suspectMatches = useMemo(() => narrowRecommendations(suspects, search, filters), [suspects, search, filters]);
  const recommendations = suspectsOnly ? suspectMatches : matches;
  const total = suspectsOnly ? suspects.length : unsuspected.length;
  const isSearching = search.trim() !== '';
  const isNarrowed = isSearching || hasFilters(filters);
  const previousRepositories = previousDay?.ranking.status === 'ready' ? previousDay.ranking.data.repositories : null;
  // The rank of a Suspect repository among the others of its kind says nothing: its mode has no comparison.
  const compareRank = useMemo(
    () =>
      previousRepositories && !suspectsOnly ? createRankComparer(withoutSuspects(select(previousRepositories))) : null,
    [previousRepositories, suspectsOnly, select]
  );
  const savedIds = useMemo(() => new Set(saved.map(({ id }) => id)), [saved]);

  const countText = () => {
    // Out of the whole view: a short list must not pass for all there is.
    const matching = isNarrowed ? `${formatInteger(recommendations.length)} of ` : '';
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
              : `Nothing in this view matches your ${criteria}, for this window and day.`
          }
          action={
            <Button appearance="outline" variant="neutral" onClick={onNarrowingClear}>
              Clear {criteria}
            </Button>
          }
        />
      );
    }
    if (suspectsOnly) {
      return (
        <EmptyState
          title="No Suspect repository in this window"
          description="This view has no Suspect repository for this window and day. Back to all, or try another window."
        />
      );
    }
    if (all.length === 0) return <NoRecommendation view={view} profile={profile} allHref={hrefWith({ view: 'all' })} />;
    return (
      <EmptyState
        title="Only Suspect repositories in this window"
        description="Their activity is unusual compared to their stars, so they are hidden. Show only Suspect repositories, or try another window."
      />
    );
  };

  return (
    <>
      <div className={styles.summary}>
        <div>
          {(suspectsOnly || all.length > 0) && (
            <Text role="status" variant="caption" color="secondary">
              {countText()}
            </Text>
          )}
          <DataDate generatedAt={generatedAt} isStale={isStale} />
        </div>
        {(suspectsOnly || suspects.length > 0) && (
          <Button
            appearance="outline"
            variant="neutral"
            size="sm"
            iconLeft={suspectsOnly ? 'eye-off' : 'eye'}
            className={styles.smallButton}
            onClick={() => onSuspectsOnlyChange(!suspectsOnly)}
          >
            {suspectsOnly ? 'Back to all' : 'Show only Suspect'}
          </Button>
        )}
      </div>
      {recommendations.length === 0 ? (
        emptyState()
      ) : (
        <RepositoryList
          key={`${view} ${window} ${generatedAt.slice(0, 10)}`}
          label="Trending repositories, by descending Trend score"
          layout={layout}
          items={recommendations}
          getRepository={({ repository }) => repository}
        >
          {({ repository, trend, rank }) => {
            const current = currentById?.get(repository.id);
            // Saved or dismissed from a past day, a repository keeps its latest known details.
            const target = current ?? repository;
            const isSuspect = [repository, target].some(({ flag }) => flag?.level === 'suspect');
            const isSaved = savedIds.has(repository.id);
            // The stars of a repository that left the data are those of the day on display.
            const savedOn = current ? undefined : generatedAt.slice(0, 10);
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
                  recommendation={{
                    rank,
                    trend,
                    window,
                    rankChange:
                      compareRank && previousDay
                        ? { change: compareRank(repository.id, rank), since: previousDay.day }
                        : undefined,
                  }}
                  collectedAt={generatedAt}
                  website={isSuspect ? undefined : current?.website}
                  filtering={{ filters, onChange: onFiltersChange }}
                  headerAction={!isSuspect && <ShareButton repository={target} actions={actions} />}
                >
                  <SaveButton repository={target} actions={actions} isSaved={isSaved} savedOn={savedOn} />
                  <RemovalButton iconLeft="eye-off" label="Dismiss" repository={target} onRemove={actions.dismiss} />
                  {current && <ReadmeButton repository={current} actions={actions} />}
                </RepositoryCard>
              </SwipeableRepository>
            );
          }}
        </RepositoryList>
      )}
    </>
  );
}

function NoRecommendation({ view, profile, allHref }: { view: View; profile: UserState['profile']; allHref: string }) {
  if (view === 'all') {
    return (
      <EmptyState
        title="Nothing to show in this window"
        description="No repository is trending here, or your exclusions and dismissed repositories leave none. Try another window."
      />
    );
  }
  return !hasTastes(profile) ? (
    <EmptyState
      title="Tell Trends what you like"
      description="Pick languages and topics to get the trending repositories that match your tastes."
      action={
        <Button as="a" href={routeHref('settings')}>
          Choose my tastes
        </Button>
      }
    />
  ) : (
    <EmptyState
      title="No match in this window"
      description="No trending repository matches your tastes. Try another window, see all of them, or add tastes."
      action={
        <div className={styles.emptyActions}>
          <Button as="a" href={allHref}>
            See all
          </Button>
          <Button as="a" href={routeHref('settings')} appearance="outline" variant="neutral">
            Edit my tastes
          </Button>
        </div>
      }
    />
  );
}
