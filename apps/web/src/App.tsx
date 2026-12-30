import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import type { IconName } from '@grasdouble/lufa_design-system';
import type { Criterion, Filters, Repository, TrendWindow } from '@grasdouble/trends_core';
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
import { navigate, navigateTyping, redirect, routeHref, trendingHref, useAppLocation } from './routing.ts';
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
  const [readmeRepository, setReadmeRepository] = useState<Repository | null>(null);
  const [layout, setLayout] = useState(readListLayout);
  const closeToast = useCallback(() => setToast(null), []);
  const actions = useMemo(() => createRepositoryActions(setToast, setReadmeRepository), []);

  const changeLayout = (newLayout: ListLayout) => {
    setLayout(newLayout);
    writeListLayout(newLayout);
  };

  const refreshAndTell = async () => {
    if (isRefreshing) return;
    setToast({ text: REFRESH_MESSAGES[await refresh()] });
  };

  // For you and All are two views of the same page.
  const page = route === 'for-you' || route === 'all' ? 'home' : route;
  const defaultView = hasTastes(userState.profile) ? 'for-you' : 'all';
  const view = route === 'for-you' || route === 'all' ? route : defaultView;
  const mainRef = usePageChange(page);
  const trending = trends.status === 'ready' ? trends.data.repositories : undefined;
  const currentById = useMemo(
    () => trending && new Map(trending.map((repository) => [repository.id, repository])),
    [trending]
  );

  const latestGeneratedAt = trends.status === 'ready' ? trends.data.generatedAt : undefined;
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
  const canCompare = page === 'home' && !isDayPending && displayedStatus === 'ready';
  const previousDay = usePastDay(canCompare ? (previousDate ?? null) : null, latestGeneratedAt);

  const { defaultWindow } = userState.profile;
  const trendWindow = query.window ?? defaultWindow;
  /** The current page with changes. Says everything it shows, whatever the defaults of whoever opens it. */
  const hrefWith = ({ view: newView = view, ...change }: TrendingChange) =>
    trendingHref(newView, {
      ...query,
      window: trendWindow,
      day: isDayPending || isDayPublished ? query.day : null,
      ...change,
    });
  const { trendingLink, changeLastFilters } = useTrendingLink(
    page === 'home' ? query : null,
    defaultView,
    defaultWindow
  );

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
      trending,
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
                { title: 'Trending repositories', url, subject: 'this view', fallbackHint: 'Try again in a browser.' },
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
        {route === 'settings' && <SettingsPage userState={userState} trending={trending} />}
      </main>
      <Toast message={toast} onClose={closeToast} />
      {readmeRepository && (
        <ReadmePanel
          repository={currentReadmeRepository ?? readmeRepository}
          isCurrent={!!currentReadmeRepository}
          onClose={() => setReadmeRepository(null)}
        />
      )}
    </div>
  );
}

/**
 * Link of the Trending page in the navigation: keeps what it showed when the user comes back from another page.
 * @param query `null` on the other pages
 */
function useTrendingLink(query: TrendingQuery | null, defaultView: View, defaultWindow: TrendWindow) {
  const [last, setLast] = useState<{ query: TrendingQuery | null; window: TrendWindow | null }>({
    query: null,
    window: null,
  });
  if (query && query !== last.query) {
    // The default window is not a choice: changing it in the settings must have an effect.
    setLast({ query, window: query.window === defaultWindow ? null : query.window });
  }
  const changeLastFilters = (change: (filters: Filters) => Filters) =>
    setLast((current) =>
      current.query ? { ...current, query: { ...current.query, filters: change(current.query.filters) } } : current
    );
  const isPlain =
    !last.query || (!last.window && !last.query.day && !last.query.search && !hasFilters(last.query.filters));
  return {
    trendingLink:
      !last.query || isPlain
        ? routeHref('home')
        : trendingHref(defaultView, { ...last.query, window: last.window ?? defaultWindow }),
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
