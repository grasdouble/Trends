import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from 'react';

import type { Filters, TrendWindow } from '@grasdouble/trends_core';
import { isDay, isTopicFiltered, NO_FILTERS, TREND_WINDOWS } from '@grasdouble/trends_core';

const VIEWS = ['for-you', 'all', 'emerging'] as const;
/** `home` shows For you or All, depending on the tastes of the user. */
const ROUTES = ['home', ...VIEWS, 'saved', 'dismissed', 'settings'] as const;

export type Route = (typeof ROUTES)[number];
export type View = (typeof VIEWS)[number];

/**
 * What the trending page shows, besides its view. Never anything personal: it is meant to be shared. Emerging has
 * neither window nor day.
 */
export type TrendingQuery = {
  /** Null for the default window of the user. */
  window: TrendWindow | null;
  /** `YYYY-MM-DD`, not necessarily a published day; null for the latest. */
  day: string | null;
  search: string;
  filters: Filters;
};

export type AppLocation = { route: Route; query: TrendingQuery };

export const EMPTY_QUERY: TrendingQuery = { window: null, day: null, search: '', filters: NO_FILTERS };

/** Browsers limit how often the URL can change: typing only writes it after a pause. */
const TYPING_PAUSE_MS = 300;

/** The view that a route asks for; undefined for the other pages and for `home`, which has no view of its own. */
export function viewOf(route: Route): View | undefined {
  return VIEWS.find((view) => view === route);
}

export function routeHref(route: Route): string {
  return route === 'home' ? '#/' : `#/${route}`;
}

export function trendingHref(view: View, { window, day, search, filters }: TrendingQuery): string {
  const parameters = new URLSearchParams();
  if (window && view !== 'emerging') parameters.set('window', window);
  if (day && view !== 'emerging') parameters.set('day', day);
  if (search) parameters.set('search', search);
  if (filters.language !== null) parameters.set('language', filters.language);
  for (const topic of filters.topics) parameters.append('topic', topic);
  return parameters.size > 0 ? `${routeHref(view)}?${parameters}` : routeHref(view);
}

/** Leaves out whatever is unknown or invalid: a link can come from anywhere. */
export function parseHash(hash: string): AppLocation {
  const queryStart = hash.indexOf('?');
  const path = queryStart === -1 ? hash : hash.slice(0, queryStart);
  const route = ROUTES.find((candidate) => routeHref(candidate) === path) ?? 'home';
  if (queryStart === -1 || (route !== 'home' && !viewOf(route))) return { route, query: EMPTY_QUERY };

  const parameters = new URLSearchParams(hash.slice(queryStart));
  if (route === 'emerging') {
    parameters.delete('window');
    parameters.delete('day');
  }
  const day = parameters.get('day');
  const language = parameters.get('language')?.trim() ?? '';
  const topics: string[] = [];
  for (const value of parameters.getAll('topic')) {
    const topic = value.trim();
    if (topic && !isTopicFiltered({ language: null, topics }, topic)) topics.push(topic);
  }
  return {
    route,
    query: {
      window: TREND_WINDOWS.find((window) => window === parameters.get('window')) ?? null,
      day: day !== null && isDay(day) ? day : null,
      search: parameters.get('search') ?? '',
      filters: { language: language === '' ? null : language, topics },
    },
  };
}

const listeners = new Set<() => void>();
/** The hash to write once the user stops typing, in place of `base`. */
let pending: { base: string; hash: string; timer: ReturnType<typeof setTimeout> } | null = null;

/** The pending hash no longer counts once the browser has moved to another one. */
function getHash(): string {
  return pending?.base === window.location.hash ? pending.hash : window.location.hash;
}

function writePending() {
  if (!pending) return;
  const { base, hash, timer } = pending;
  clearTimeout(timer);
  pending = null;
  if (base === window.location.hash) window.history.replaceState(window.history.state, '', hash);
}

function notify() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener('hashchange', listener);
  return () => {
    writePending();
    listeners.delete(listener);
    window.removeEventListener('hashchange', listener);
  };
}

/** Adds a history entry, unless nothing changes. */
export function navigate(hash: string, state: unknown = null) {
  if (hash === getHash()) return;
  writePending();
  window.history.pushState(state, '', hash);
  notify();
}

/** Changes the current history entry. */
export function redirect(hash: string) {
  writePending();
  window.history.replaceState(window.history.state, '', hash);
  notify();
}

const SEARCH_ENTRY = 'search';

/** For each keystroke of a search: adds one history entry when the search starts, then keeps changing it. */
export function navigateTyping(hash: string) {
  const isSearching = parseHash(getHash()).query.search !== '' || window.history.state === SEARCH_ENTRY;
  if (!isSearching) {
    navigate(hash, SEARCH_ENTRY);
    return;
  }
  clearTimeout(pending?.timer);
  pending = { base: window.location.hash, hash, timer: setTimeout(writePending, TYPING_PAUSE_MS) };
  notify();
}

/** Hash routing: GitHub Pages only serves the root document. */
export function useAppLocation(): AppLocation {
  const hash = useSyncExternalStore(subscribe, getHash);
  return useMemo(() => parseHash(hash), [hash]);
}

const OVERLAY_ENTRY = 'overlay';

/**
 * Something open over the page, with a history entry of its own at the same address: going back closes it, and closing
 * it goes back. It does not come back with the entry, neither after a reload nor when going forward.
 */
export function useOverlay<T>(): { content: T | null; open: (content: T) => void; close: () => void } {
  const [content, setContent] = useState<T | null>(null);
  /** Going back takes a moment: a second time would leave the page. */
  const isLeaving = useRef(false);

  const open = useCallback((newContent: T) => {
    writePending();
    // An entry that could not be left is an ordinary one from now on.
    if (window.history.state === OVERLAY_ENTRY) window.history.replaceState(null, '');
    window.history.pushState(OVERLAY_ENTRY, '');
    isLeaving.current = false;
    setContent(newContent);
  }, []);

  const close = useCallback(() => {
    if (isLeaving.current) return;
    isLeaving.current = true;
    window.history.back();
  }, []);

  const followHistory = useEffectEvent(() => {
    if (window.history.state !== OVERLAY_ENTRY) setContent(null);
    else if (content === null) close();
  });

  useEffect(() => {
    const onPopState = () => {
      isLeaving.current = false;
      followHistory();
    };
    window.addEventListener('popstate', onPopState);
    // Reloaded while open.
    if (window.history.state === OVERLAY_ENTRY) close();
    return () => window.removeEventListener('popstate', onPopState);
  }, [close]);

  return { content, open, close };
}
