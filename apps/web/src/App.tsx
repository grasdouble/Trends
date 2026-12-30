import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import type { IconName } from '@grasdouble/lufa_design-system';
import type { CollectedRepository, Criterion, Filters, Repository, TrendWindow } from '@grasdouble/trends_core';
import { Icon, useTheme } from '@grasdouble/lufa_design-system';
import { addFilter, hasFilters, hasTastes, removeFilter } from '@grasdouble/trends_core';

import type { RefreshOutcome } from './data/useTrendsData.ts';
import type { ProfileFilterHandler } from './pages/filter-profile-actions.ts';
import type { TrendingChange } from './pages/RecommendationsPage.tsx';
import type { Route, TrendingQuery, View } from './routing.ts';
import type { ListLayout } from './storage/storage.ts';
import type { ToastMessage } from './ui/Toast.tsx';
import styles from './App.module.css';
import { usePastDay } from './data/usePastDay.ts';
import { useTrendsData } from './data/useTrendsData.ts';
import { DismissedPage } from './pages/DismissedPage.tsx';
import { createFilterProfileActions } from './pages/filter-profile-actions.ts';
import { RecommendationsPage } from './pages/RecommendationsPage.tsx';
import { SavedPage } from './pages/SavedPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { ReadmePanel } from './readme/ReadmePanel.tsx';
import { createRepositoryActions } from './repositories/repository-actions.ts';
import {
  navigate,
  navigateTyping,
  redirect,
  routeHref,
  trendingHref,
  useAppLocation,
  useOverlay,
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
  const { route, query } = useAppLocation();
  const { userState, problem } = useUserState();
  const { trends, days, reload, refresh, isRefreshing } = useTrendsData();
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const { content: readmeRepository, open: openReadme, close: closeReadme } = useOverlay<Repository>();
  const [layout, setLayout] = useState(readListLayout);
  const closeToast = useCallback(() => setToast(null), []);
  const actions = useMemo(() => createRepositoryActions(setToast, openReadme), [openReadme]);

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
  const mainRef = usePageChange(page);
  const latest = trends.status === 'ready' ? trends.data : undefined;
  /** Trending or not: a repository in both lists comes from the trending ones. */
  const currentById = useMemo(
    () =>
      latest &&
      new Map<number, CollectedRepository>(
        [...(latest.emerging ?? []), ...latest.repositories].map((repository) => [repository.id, repository])
      ),
    [latest]
  );
  const currentRepositories = useMemo(() => currentById && [...currentById.values()], [currentById]);

  const latestGeneratedAt = latest?.generatedAt;
  const latestDay = latestGeneratedAt?.slice(0, 10);
  const pastDays = useMemo(() => (latestDay && days ? days.filter((day) => day < latestDay) : []), [days, latestDay]);
  // A link can hold any day, and a refresh can take the one on display out of the list.
  const isDayPublished = query.day !== null && pastDays.includes(query.day);
  const pastDay = usePastDay(isDayPublished ? query.day : null, latestGeneratedAt);
  const isDayPending = query.day !== null && (latestDay === undefined || days === null);
  const unavailableDay = isDayPending || isDayPublished || query.day === latestDay ? null : query.day;

  const displayedStatus = pastDay ? pastDay.ranking.status : trends.status;
  // Most recent first: the one before the day on display. Only downloaded once that day is there.
  const previousDate = pastDays[isDayPublished && query.day !== null ? pastDays.indexOf(query.day) + 1 : 0];
  const canCompare = page === 'home' && view !== 'emerging' && !isDayPending && displayedStatus === 'ready';
  const previousDay = usePastDay(canCompare ? (previousDate ?? null) : null, latestGeneratedAt);

  const { defaultWindow } = userState.profile;
  const { trendingLink, lastRanking, changeLastFilters } = useTrendingLink(
    page === 'home' ? query : null,
    view === 'emerging',
    defaultView,
    defaultWindow
  );
  // Emerging has none of its own: the other views get theirs back.
  const chosen = view === 'emerging' ? lastRanking : query;
  const trendWindow = chosen.window ?? defaultWindow;
  const chosenDay =
    chosen.day !== null && (latestDay === undefined || days === null || pastDays.includes(chosen.day))
      ? chosen.day
      : null;
  /** The current page with changes. Says everything it shows, whatever the defaults of whoever opens it. */
  const hrefWith = ({ view: newView = view, ...change }: TrendingChange) =>
    trendingHref(newView, {
      ...query,
      window: trendWindow,
      day: chosenDay,
      ...change,
    });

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

  const currentReadmeRepository = readmeRepository && currentById?.get(readmeRepository.id);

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
            pastDays={pastDays}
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
            collectedAt={latestGeneratedAt}
            layout={layout}
            onLayoutChange={changeLayout}
            actions={actions}
          />
        )}
        {route === 'settings' && <SettingsPage userState={userState} repositories={currentRepositories} />}
      </main>
      <Toast message={toast} onClose={closeToast} />
      {readmeRepository && (
        <ReadmePanel
          repository={currentReadmeRepository ?? readmeRepository}
          isCurrent={!!currentReadmeRepository}
          onClose={closeReadme}
        />
      )}
    </div>
  );
}

/**
 * Link of the Trending page in the navigation: keeps what it showed when the user comes back from another page.
 * @param query `null` on the other pages
 * @param isEmerging whether the query is the one of Emerging, which leaves the last window and day as they were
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
      ...(isEmerging
        ? { query: { ...query, day: last.query?.day ?? null }, window: last.window }
        : // The default window is not a choice: changing it in the settings must have an effect.
          { query, window: query.window === defaultWindow ? null : query.window }),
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
    lastRanking: { window: last.window, day: last.query?.day ?? null },
    changeLastFilters,
  };
}

/** Does what a browser does when loading another page: title, scroll and focus go back to the start. */
function usePageChange(page: Route) {
  const mainRef = useRef<HTMLElement>(null);
  const previousPage = useRef(page);
  useEffect(() => {
    const label = PAGES.find(({ route }) => route === page)?.label;
    document.title = page === 'home' || !label ? 'Trends' : `${label} · Trends`;
    if (previousPage.current === page) return;
    previousPage.current = page;
    window.scrollTo(0, 0);
    mainRef.current?.focus({ preventScroll: true });
  }, [page]);
  return mainRef;
}
