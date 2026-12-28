import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { IconName } from '@grasdouble/lufa_design-system';
import type { Repository, TrendWindow } from '@grasdouble/trends_core';
import { Icon, useTheme } from '@grasdouble/lufa_design-system';
import { hasTastes } from '@grasdouble/trends_core';

import type { RefreshOutcome } from './data/useTrendsData.ts';
import type { Route } from './routing.ts';
import type { ToastMessage } from './ui/Toast.tsx';
import styles from './App.module.css';
import { usePastDay } from './data/usePastDay.ts';
import { useTrendsData } from './data/useTrendsData.ts';
import { DismissedPage } from './pages/DismissedPage.tsx';
import { RecommendationsPage } from './pages/RecommendationsPage.tsx';
import { SavedPage } from './pages/SavedPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { ReadmePanel } from './readme/ReadmePanel.tsx';
import { createRepositoryActions } from './repositories/repository-actions.ts';
import { routeHref, useRoute } from './routing.ts';
import { useUserState } from './storage/storage.ts';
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
  const route = useRoute();
  const { userState, problem } = useUserState();
  const { trends, days, reload, refresh, isRefreshing } = useTrendsData();
  /** Null until the user picks one: the default window applies. */
  const [pickedWindow, setPickedWindow] = useState<TrendWindow | null>(null);
  /** Null for the latest day. */
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [readmeRepository, setReadmeRepository] = useState<Repository | null>(null);
  const closeToast = useCallback(() => setToast(null), []);
  const actions = useMemo(() => createRepositoryActions(setToast, setReadmeRepository), []);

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
  const pastDays = useMemo(
    () => (latestGeneratedAt ? days.filter((day) => day < latestGeneratedAt.slice(0, 10)) : []),
    [days, latestGeneratedAt]
  );
  // A refresh can take the picked day out of the list.
  const pastDay = usePastDay(pickedDay !== null && pastDays.includes(pickedDay) ? pickedDay : null, latestGeneratedAt);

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
                href={routeHref(target)}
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
            window={pickedWindow ?? userState.profile.defaultWindow}
            onWindowChange={setPickedWindow}
            trends={trends}
            currentById={currentById}
            pastDays={pastDays}
            pastDay={pastDay}
            onDayChange={setPickedDay}
            onReload={reload}
            onRefresh={() => void refreshAndTell()}
            isRefreshing={isRefreshing}
            userState={userState}
            actions={actions}
          />
        )}
        {route === 'saved' && <SavedPage saved={userState.saved} currentById={currentById} actions={actions} />}
        {route === 'dismissed' && (
          <DismissedPage dismissed={userState.dismissed} currentById={currentById} actions={actions} />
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
