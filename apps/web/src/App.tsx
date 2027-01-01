import type { RefObject } from 'react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import type { IconName } from '@grasdouble/lufa_design-system';
import type { Criterion, Filters, Repository, TrendWindow } from '@grasdouble/trends_core';
import { Icon, useTheme } from '@grasdouble/lufa_design-system';
import { addFilter, hasFilters, hasTastes, removeFilter } from '@grasdouble/trends_core';

import type { RefreshOutcome } from './data/useTrendsData.ts';
import type { ProfileFilterHandler } from './pages/filter-profile-actions.ts';
import type { TrendingChange } from './pages/RecommendationsPage.tsx';
import type { RepositoryLocation, Route, TrendingQuery, View } from './routing.ts';
import type { ListLayout } from './storage/storage.ts';
import type { ToastMessage } from './ui/Toast.tsx';
import styles from './App.module.css';
import { byIdOf, indexRepositories } from './data/current-repositories.ts';
import { usePastDay } from './data/usePastDay.ts';
import { useTrendsData } from './data/useTrendsData.ts';
import { HowItWorksPage } from './how-it-works/HowItWorksPage.tsx';
import { DismissedPage } from './pages/DismissedPage.tsx';
import { createFilterProfileActions } from './pages/filter-profile-actions.ts';
import { RecommendationsPage } from './pages/RecommendationsPage.tsx';
import { SavedPage } from './pages/SavedPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { findNeighbor } from './repositories/focus-neighbor.ts';
import { createRepositoryActions } from './repositories/repository-actions.ts';
import { findRepository } from './repository-page/find-repository.ts';
import { RepositoryPage } from './repository-page/RepositoryPage.tsx';
import {
  absoluteUrl,
  closeRepository,
  navigate,
  navigateTyping,
  redirect,
  repositoryHref,
  routeHref,
  trendingHref,
  useAppLocation,
  viewOf,
} from './routing.ts';
import { shareLink } from './share.ts';
import { readListLayout, useUserState, writeListLayout } from './storage/storage.ts';
import { UserStateProblemBanner } from './storage/UserStateProblemBanner.tsx';
import { Toast } from './ui/Toast.tsx';

type Page = { route: Route; label: string; icon: IconName };

const PAGES: readonly Page[] = [
  { route: 'home', label: 'Trending', icon: 'home' },
  { route: 'saved', label: 'Saved', icon: 'heart' },
  { route: 'dismissed', label: 'Dismissed', icon: 'eye-off' },
  { route: 'settings', label: 'Settings', icon: 'settings' },
];

const REFRESH_MESSAGES: Readonly<Record<RefreshOutcome, string>> = {
  updated: 'Newer data loaded',
  unchanged: 'No newer data yet: it is collected once a day',
  failed: 'The data could not be refreshed. Check your connection and try again.',
};

export function App() {
  // Applies the stored color mode, or the one of the system, to the document.
  useTheme();
  const { route, query, repository: openedRepository, howItWorks } = useAppLocation();
  const { userState, problem } = useUserState();
  const { trends, dayIndex, reload, refresh, isRefreshing } = useTrendsData();
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [layout, setLayout] = useState(readListLayout);
  const closeToast = useCallback(() => setToast(null), []);
  const actions = useMemo(() => createRepositoryActions(setToast), []);

  const changeLayout = (newLayout: ListLayout) => {
    setLayout(newLayout);
    writeListLayout(newLayout);
  };

  const refreshAndTell = async () => {
    if (isRefreshing) return;
    setToast({ text: REFRESH_MESSAGES[await refresh()] });
  };

  // The views share the same page.
  const page = viewOf(route) ? 'home' : route;
  const defaultView = hasTastes(userState.profile) ? 'for-you' : 'all';
  const view = viewOf(route) ?? defaultView;
  const mainRef = usePageChange(page, howItWorks ? 'How it works' : openedRepository?.fullName);
  const latest = trends.status === 'ready' ? trends.data : undefined;
  const latestVersion = latest && `${latest.generatedAt} ${latest.isPartial ? 'partial' : 'complete'}`;
  // Only complete ones are published as days.
  const lastCompleteDay = usePastDay(latest?.isPartial ? (dayIndex?.days[0] ?? null) : null, latestVersion);
  const lastComplete = lastCompleteDay?.ranking.status === 'ready' ? lastCompleteDay.ranking.data : undefined;
  const currentById = useMemo(() => latest && indexRepositories(latest, lastComplete), [latest, lastComplete]);
  const currentRepositories = useMemo(() => currentById && [...currentById.values()], [currentById]);
  /** Whether a repository that is not among the current ones really left the data. */
  const canTellMissing = latest !== undefined && (!latest.isPartial || lastComplete !== undefined);

  const latestGeneratedAt = latest?.generatedAt;
  const latestDay = latestGeneratedAt?.slice(0, 10);
  const { pastDays, emergingPastDays } = useMemo(() => {
    const isPast = (day: string) => latestDay !== undefined && day < latestDay;
    return {
      pastDays: dayIndex?.days.filter(isPast) ?? [],
      emergingPastDays: dayIndex?.emergingDays?.filter(isPast) ?? [],
    };
  }, [dayIndex, latestDay]);
  const viewPastDays = view === 'emerging' ? emergingPastDays : pastDays;
  // A link can hold any day, and a refresh can take the one on display out of the list.
  const isDayPublished = query.day !== null && viewPastDays.includes(query.day);
  const pastDay = usePastDay(isDayPublished ? query.day : null, latestVersion);
  const isDayPending = query.day !== null && (latestDay === undefined || dayIndex === null);
  const unavailableDay = isDayPending || isDayPublished || query.day === latestDay ? null : query.day;

  const displayedStatus = pastDay ? pastDay.ranking.status : trends.status;
  // Most recent first: the one before the day on display. Only downloaded once that day is there.
  const previousDate = viewPastDays[isDayPublished && query.day !== null ? viewPastDays.indexOf(query.day) + 1 : 0];
  // The ranks of a partial list say nothing.
  const isRanked = pastDay !== null || !latest?.isPartial;
  const canCompare = page === 'home' && view !== 'emerging' && !isDayPending && displayedStatus === 'ready' && isRanked;
  const previousDay = usePastDay(canCompare ? (previousDate ?? null) : null, latestVersion);

  const { defaultWindow } = userState.profile;
  const { trendingLink, lastWindow, changeLastFilters } = useTrendingLink(
    page === 'home' ? query : null,
    view === 'emerging',
    defaultView,
    defaultWindow
  );
  // Emerging has none of its own: the other views get theirs back.
  const trendWindow = (view === 'emerging' ? lastWindow : query.window) ?? defaultWindow;
  /**
   * The current page with changes. Says everything it shows, whatever the defaults of whoever opens it. Another view is
   * asked for the same day, even one that only All and For you have: Emerging says so, and they get it back from there.
   */
  const hrefWith = ({ view: newView = view, ...change }: TrendingChange) => {
    const keptDays = newView === view ? viewPastDays : pastDays;
    const isDayKept = isDayPending || (query.day !== null && keptDays.includes(query.day));
    return trendingHref(newView, { ...query, window: trendWindow, day: isDayKept ? query.day : null, ...change });
  };

  /** Changing the tastes can change the view that a plain `#/` opens, but not the one on screen. */
  const pinView = () => {
    if (route === 'home') redirect(trendingHref(view, query));
  };
  const restoreFilter = (filter: Criterion) => {
    if (page !== 'home') {
      changeLastFilters((filters) => addFilter(filters, filter));
      return;
    }
    const filters = addFilter(query.filters, filter);
    if (filters === query.filters) pinView();
    else navigate(hrefWith({ filters }));
  };
  // Undo comes later: it must start from what the page shows then.
  const restoreFilterRef = useRef(restoreFilter);
  useLayoutEffect(() => {
    restoreFilterRef.current = restoreFilter;
  });
  const changeProfileFromFilter: ProfileFilterHandler = (action, filter) =>
    createFilterProfileActions({
      repositories: currentRepositories,
      pinView,
      removeFilter: (filter) => navigate(hrefWith({ filters: removeFilter(query.filters, filter) })),
      restoreFilter: (filter) => restoreFilterRef.current(filter),
      showToast: setToast,
    })[action](filter);

  const openedDay = openedRepository?.day ?? null;
  const isOpenedDayPublished = openedDay !== null && pastDays.includes(openedDay);
  const otherDay = usePastDay(isOpenedDayPublished && openedDay !== pastDay?.day ? openedDay : null, latestVersion);
  const openedPastDay = isOpenedDayPublished ? (otherDay ?? pastDay) : null;
  const openedData = openedPastDay?.ranking.status === 'ready' ? openedPastDay.ranking.data : undefined;
  const openedPastRepositories = useMemo(() => openedData && [...byIdOf(openedData).values()], [openedData]);

  const neighborRef = useRef<HTMLElement>(null);
  useFocusAfterOverlay(openedRepository !== null || howItWorks !== null, neighborRef);
  const dismissOpened = (repository: Repository) => {
    // The link that opened the page goes away with its card.
    const link = document.querySelector(`main h2 a[href="${window.location.hash}"]`);
    neighborRef.current = link && findNeighbor(link);
    closeRepository();
    actions.dismiss(repository);
  };
  const shareRepositoryPage = (location: RepositoryLocation) =>
    void shareLink(
      {
        title: location.fullName,
        url: absoluteUrl(repositoryHref(location)),
        subject: location.fullName,
        fallbackHint: 'Try again in a browser.',
      },
      setToast
    );

  return (
    <div className={styles.app}>
      <header className={styles.header}>
        <div className={styles.bar}>
          <a href={routeHref('home')} className={styles.brand}>
            <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width="28" height="28" />
            Trends
          </a>
          <nav aria-label="Main" className={styles.nav}>
            {PAGES.map(({ route: target, label, icon }) => (
              <a
                key={target}
                href={target === 'home' ? trendingLink : routeHref(target)}
                aria-current={target === page ? 'page' : undefined}
                className={styles.navLink}
              >
                <Icon name={icon} size="sm" />
                {label}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <main ref={mainRef} tabIndex={-1} className={styles.main}>
        {problem && <UserStateProblemBanner problem={problem} />}
        {page === 'home' && (
          <RecommendationsPage
            view={view}
            window={trendWindow}
            search={query.search}
            filters={query.filters}
            hrefWith={hrefWith}
            onChange={(change) => navigate(hrefWith(change))}
            onSearchChange={(search) => navigateTyping(hrefWith({ search }))}
            trends={trends}
            currentById={currentById}
            pastDays={viewPastDays}
            pastDay={pastDay}
            previousDay={previousDay}
            isDayPending={isDayPending}
            unavailableDay={unavailableDay}
            onUnavailableDayClose={() => redirect(hrefWith({}))}
            onReload={reload}
            onRefresh={() => void refreshAndTell()}
            isRefreshing={isRefreshing}
            onShareView={(url) =>
              void shareLink(
                {
                  title: view === 'emerging' ? 'Emerging repositories' : 'Trending repositories',
                  url,
                  subject: 'this view',
                  fallbackHint: 'Try again in a browser.',
                },
                setToast
              )
            }
            layout={layout}
            onLayoutChange={changeLayout}
            userState={userState}
            actions={actions}
            onProfileChange={changeProfileFromFilter}
          />
        )}
        {route === 'saved' && (
          <SavedPage
            saved={userState.saved}
            currentById={currentById}
            canTellMissing={canTellMissing}
            collectedAt={latestGeneratedAt}
            layout={layout}
            onLayoutChange={changeLayout}
            actions={actions}
          />
        )}
        {route === 'dismissed' && (
          <DismissedPage
            dismissed={userState.dismissed}
            currentById={currentById}
            canTellMissing={canTellMissing}
            collectedAt={latestGeneratedAt}
            layout={layout}
            onLayoutChange={changeLayout}
            actions={actions}
          />
        )}
        {route === 'settings' && <SettingsPage userState={userState} repositories={currentRepositories} />}
      </main>
      <Toast message={openedRepository || howItWorks ? null : toast} onClose={closeToast} />
      {openedRepository && (
        <RepositoryPage
          // Another repository starts over: scroll, focus and README.
          key={repositoryHref(openedRepository)}
          location={openedRepository}
          found={findRepository(openedRepository.fullName, {
            trends,
            currentById,
            currentRepositories,
            canTellMissing,
            isLastCompleteLoading:
              lastCompleteDay?.ranking.status === 'loading' || (latest?.isPartial === true && dayIndex === null),
            pastDay: openedPastDay,
            pastRepositories: openedPastRepositories,
            isDayPending: openedDay !== null && dayIndex === null,
            userState,
          })}
          latestDay={latestDay}
          currentRepositories={currentRepositories}
          userState={userState}
          actions={actions}
          onDismiss={dismissOpened}
          onShare={shareRepositoryPage}
          onReload={reload}
          toast={<Toast message={howItWorks ? null : toast} onClose={closeToast} />}
        />
      )}
      {/* After the repository page: it opens over it. */}
      {howItWorks && (
        <HowItWorksPage section={howItWorks.section} toast={<Toast message={toast} onClose={closeToast} />} />
      )}
    </div>
  );
}

/**
 * Link of the Trending page in the navigation: keeps what it showed when the user comes back from another page.
 * @param query `null` on the other pages
 * @param isEmerging whether the query is the one of Emerging, which leaves the last window as it was
 */
function useTrendingLink(
  query: TrendingQuery | null,
  isEmerging: boolean,
  defaultView: View,
  defaultWindow: TrendWindow
) {
  const [last, setLast] = useState<{
    /** What it was last updated from. */
    source: TrendingQuery | null;
    isEmerging: boolean;
    query: TrendingQuery | null;
    window: TrendWindow | null;
  }>({ source: null, isEmerging, query: null, window: null });
  if (query && (query !== last.source || isEmerging !== last.isEmerging)) {
    setLast({
      source: query,
      isEmerging,
      query,
      // The default window is not a choice: changing it in the settings must have an effect.
      window: isEmerging ? last.window : query.window === defaultWindow ? null : query.window,
    });
  }
  const changeLastFilters = (change: (filters: Filters) => Filters) =>
    setLast((current) =>
      current.query
        ? { ...current, source: null, query: { ...current.query, filters: change(current.query.filters) } }
        : current
    );
  const isPlain =
    !last.query || (!last.window && !last.query.day && !last.query.search && !hasFilters(last.query.filters));
  return {
    trendingLink:
      !last.query || isPlain
        ? routeHref('home')
        : trendingHref(defaultView, { ...last.query, window: last.window ?? defaultWindow }),
    lastWindow: last.window,
    changeLastFilters,
  };
}

/**
 * The dialog gives the focus back to what opened it. When that is gone, or for a link that opened the app, the focus
 * goes to the element of this ref, or to the page.
 */
function useFocusAfterOverlay(isOpen: boolean, targetRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!isOpen) return;
    return () => {
      const target = targetRef.current;
      targetRef.current = null;
      if (document.activeElement !== document.body) return;
      (target?.isConnected ? target : document.querySelector('main'))?.focus({ preventScroll: true });
    };
  }, [isOpen, targetRef]);
}

/**
 * Does what a browser does when loading another page: title, scroll and focus go back to the start.
 * @param openedTitle title of what is open over it
 */
function usePageChange(page: Route, openedTitle: string | undefined) {
  const mainRef = useRef<HTMLElement>(null);
  const previousPage = useRef(page);
  useEffect(() => {
    const label = openedTitle ?? (page === 'home' ? undefined : PAGES.find(({ route }) => route === page)?.label);
    document.title = label ? `${label} · Trends` : 'Trends';
  }, [page, openedTitle]);
  useEffect(() => {
    if (previousPage.current === page) return;
    previousPage.current = page;
    window.scrollTo(0, 0);
    mainRef.current?.focus({ preventScroll: true });
  }, [page]);
  return mainRef;
}
