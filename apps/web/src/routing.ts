import { useMemo, useSyncExternalStore } from 'react';

import type { Filters, TrendWindow } from '@grasdouble/trends_core';
import { isTopicFiltered, NO_FILTERS, TREND_WINDOWS } from '@grasdouble/trends_core';

/** `home` shows For you or All, depending on the tastes of the user. */
const ROUTES = ['home', 'for-you', 'all', 'saved', 'dismissed', 'settings'] as const;

export type Route = (typeof ROUTES)[number];
export type View = 'for-you' | 'all';

/** What the trending page shows, besides its view. Never anything personal: it is meant to be shared. */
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

export function routeHref(route: Route): string {
  return route === 'home' ? '#/' : `#/${route}`;
}

export function trendingHref(view: View, { window, day, search, filters }: TrendingQuery): string {
  const parameters = new URLSearchParams();
  if (window) parameters.set('window', window);
  if (day) parameters.set('day', day);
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
  const isTrending = route === 'home' || route === 'for-you' || route === 'all';
  if (queryStart === -1 || !isTrending) return { route, query: EMPTY_QUERY };

  const parameters = new URLSearchParams(hash.slice(queryStart));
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

function isDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  // Some browsers turn February 30 into March 2.
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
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
