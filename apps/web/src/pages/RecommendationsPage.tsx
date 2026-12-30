import type { ReactNode } from 'react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import type {
  EmergingRepository,
  Filters,
  Recommendation,
  TrendingRepository,
  TrendWindow,
  UserState,
} from '@grasdouble/trends_core';
import { Alert, Button, Text, VisuallyHidden } from '@grasdouble/lufa_design-system';
import {
  createRankComparer,
  hasFilters,
  hasTastes,
  NO_FILTERS,
  selectAll,
  selectEmerging,
  selectForYou,
  TREND_WINDOWS,
  withoutSuspects,
} from '@grasdouble/trends_core';

import type { CurrentRepository } from '../data/current-repositories.ts';
import type { PastDay } from '../data/usePastDay.ts';
import type { TrendsDataState } from '../data/useTrendsData.ts';
import type { RepositoryActions } from '../repositories/repository-actions.ts';
import type { TrendingQuery, View } from '../routing.ts';
import type { ListLayout } from '../storage/storage.ts';
import type { ProfileFilterHandler } from './filter-profile-actions.ts';
import type { RankedViewProps } from './RankedView.tsx';
import { formatDay, WINDOW_LABELS } from '../format.ts';
import { InstallHint } from '../install/InstallHint.tsx';
import { LayoutButton } from '../repositories/LayoutButton.tsx';
import { absoluteUrl, routeHref, trendingHref } from '../routing.ts';
import { EmptyState } from '../ui/EmptyState.tsx';
import { RefreshIcon } from '../ui/RefreshIcon.tsx';
import { SegmentedControl } from '../ui/SegmentedControl.tsx';
import { ShareIcon } from '../ui/ShareIcon.tsx';
import { Tabs } from '../ui/Tabs.tsx';
import { ActiveFilters } from './ActiveFilters.tsx';
import { DayPicker } from './DayPicker.tsx';
import { RankedView, Summary } from './RankedView.tsx';
import styles from './RecommendationsPage.module.css';
import { SearchField } from './SearchField.tsx';

/** What to change on the page; the rest stays. */
export type TrendingChange = Partial<TrendingQuery> & { view?: View };

const VIEWS = [
  { value: 'for-you', label: 'For you' },
  { value: 'all', label: 'All' },
  { value: 'emerging', label: 'Emerging' },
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
  currentById: ReadonlyMap<number, CurrentRepository> | undefined;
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

  /** Not disabled while refreshing: that would drop the keyboard focus. */
  const refreshProps = {
    appearance: 'outline',
    variant: 'neutral',
    size: 'sm',
    className: styles.smallButton,
    'aria-disabled': isRefreshing,
    onClick: onRefresh,
  } as const;
  const refreshLabel = isRefreshing ? 'Refreshing…' : 'Refresh';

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

  const viewProps = {
    day: pastDay?.day ?? null,
    isStale: !pastDay && trends.status === 'ready' && trends.isStale,
    isPartial: !pastDay && trends.status === 'ready' && trends.data.isPartial === true,
    search,
    filters,
    currentById: props.currentById,
    layout,
    userState,
    actions: props.actions,
    suspectsOnly,
    onSuspectsOnlyChange: setSuspectsOnly,
    onFiltersChange: changeFiltersFromCard,
    onNarrowingClear: clearNarrowing,
  };

  return (
    <>
      <InstallHint />
      <VisuallyHidden as="h1">{view === 'emerging' ? 'Emerging' : 'Trending'} repositories</VisuallyHidden>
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
                onShareView(absoluteUrl(trendingHref(view, { window, day: pastDay?.day ?? null, search, filters })))
              }
            >
              <ShareIcon />
            </Button>
          </div>
        }
      >
        <div ref={toolbarRef} className={styles.toolbar}>
          {view !== 'emerging' && (
            <SegmentedControl
              label="Window"
              options={WINDOW_OPTIONS}
              value={window}
              onChange={(newWindow) => onChange({ window: newWindow })}
            />
          )}
          {view !== 'emerging' && trends.status === 'ready' && (
            <div className={styles.data}>
              {pastDays.length > 0 && (
                <DayPicker
                  latestDay={trends.data.generatedAt.slice(0, 10)}
                  pastDays={pastDays}
                  value={pastDay?.day ?? null}
                  onChange={(day) => onChange({ day })}
                />
              )}
              <Button {...refreshProps}>{refreshLabel}</Button>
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
          {view !== 'emerging' && window === '24h' && (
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
          view === 'emerging' ? (
            <EmergingRepositories
              {...viewProps}
              generatedAt={ranking.data.generatedAt}
              emerging={ranking.data.emerging}
              action={
                <Button {...refreshProps} title={refreshLabel} aria-label={refreshLabel}>
                  <RefreshIcon />
                </Button>
              }
            />
          ) : (
            <Recommendations
              {...viewProps}
              generatedAt={ranking.data.generatedAt}
              view={view}
              window={window}
              hrefWith={props.hrefWith}
              repositories={ranking.data.repositories}
              previousDay={props.previousDay}
            />
          )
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
      Loading the repositories…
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
      description="The repositories have not been collected yet. They are collected regularly: come back soon."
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

type ViewProps = Omit<RankedViewProps<Recommendation>, 'items' | 'texts' | 'listKey' | 'getMeasures' | 'action'>;

function Recommendations({
  view,
  window,
  hrefWith,
  repositories,
  previousDay,
  ...viewProps
}: ViewProps &
  Pick<RecommendationsPageProps, 'window' | 'hrefWith' | 'previousDay'> & {
    view: Exclude<View, 'emerging'>;
    repositories: readonly TrendingRepository[];
  }) {
  const { generatedAt, userState, suspectsOnly } = viewProps;
  const { profile, dismissed } = userState;
  const select = useCallback(
    (from: readonly TrendingRepository[]) =>
      (view === 'all' ? selectAll : selectForYou)(from, window, { profile, dismissed }),
    [view, window, profile, dismissed]
  );
  const items = useMemo(() => select(repositories), [select, repositories]);
  const previousRepositories = previousDay?.ranking.status === 'ready' ? previousDay.ranking.data.repositories : null;
  // The rank of a Suspect repository among the others of its kind says nothing: its mode has no comparison.
  const compareRank = useMemo(
    () =>
      previousRepositories && !suspectsOnly ? createRankComparer(withoutSuspects(select(previousRepositories))) : null,
    [previousRepositories, suspectsOnly, select]
  );

  return (
    <RankedView
      {...viewProps}
      items={items}
      listKey={`${view} ${window} ${generatedAt.slice(0, 10)}`}
      texts={{
        list: 'Trending repositories, by descending Trend score',
        scope: ', for this window and day',
        empty: <NoRecommendation view={view} profile={profile} allHref={hrefWith({ view: 'all' })} />,
        noSuspect: {
          title: 'No Suspect repository in this window',
          description:
            'This view has no Suspect repository for this window and day. Back to all, or try another window.',
        },
        onlySuspects: {
          title: 'Only Suspect repositories in this window',
          description:
            'Their activity is unusual compared to their stars, so they are hidden. Show only Suspect repositories, or try another window.',
        },
      }}
      getMeasures={({ repository, trend, rank }) => ({
        recommendation: {
          rank,
          trend,
          window,
          rankChange:
            compareRank && previousDay
              ? { change: compareRank(repository.id, rank), since: previousDay.day }
              : undefined,
        },
      })}
    />
  );
}

/** The latest data only: Emerging has no past days. */
function EmergingRepositories({
  emerging,
  action,
  ...viewProps
}: ViewProps & {
  /** Undefined in data collected before this view existed. */
  emerging: readonly EmergingRepository[] | undefined;
  action: ReactNode;
}) {
  const { generatedAt, isStale, isPartial, userState } = viewProps;
  const { profile, dismissed } = userState;
  const items = useMemo(() => selectEmerging(emerging ?? [], { profile, dismissed }), [emerging, profile, dismissed]);
  if (!emerging) {
    return (
      <>
        <Summary generatedAt={generatedAt} isStale={isStale} isPartial={isPartial}>
          {action}
        </Summary>
        <EmptyState
          title="No Emerging data yet"
          description="Emerging repositories appear after the next collection. There is one a day: come back soon."
        />
      </>
    );
  }
  return (
    <RankedView
      {...viewProps}
      items={items}
      listKey={`emerging ${generatedAt.slice(0, 10)}`}
      action={action}
      texts={{
        list: 'Emerging repositories, by descending acceleration',
        scope: '',
        empty: (
          <EmptyState
            title="No Emerging repository today"
            description="No small repository is gaining stars much faster than usual, or your exclusions and dismissed repositories leave none."
          />
        ),
        noSuspect: {
          title: 'No Suspect repository in this view',
          description: 'None of the Emerging repositories is Suspect. Back to all to see them.',
        },
        onlySuspects: {
          title: 'Only Suspect repositories in this view',
          description:
            'Their activity is unusual compared to their stars, so they are hidden. Show only Suspect repositories to see them.',
        },
      }}
      getMeasures={({ repository, rank }) => ({ emerging: { rank, measure: repository.emerging } })}
    />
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
