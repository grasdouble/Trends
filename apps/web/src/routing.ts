import { useEffect, useMemo, useSyncExternalStore } from 'react';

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

/** A repository page, opened over any other. */
export type RepositoryLocation = {
  /** `owner/name` */
  fullName: string;
  /** Past day whose figures it shows, as `YYYY-MM-DD`; null for the latest. */
  day: string | null;
};

/** What GitHub accepts in a name, so that nothing else gets into the page nor into its links. */
const REPOSITORY_PATH = /^#\/repo\/([a-z\d][\w-]{0,38}\/(?!\.{1,2}$)[\w.-]{1,100})$/i;

export function repositoryHref({ fullName, day }: RepositoryLocation): string {
  return `#/repo/${fullName}${day === null ? '' : `?day=${day}`}`;
}

/** Null for anything else than a repository page. An invalid day is left out. */
export function parseRepositoryHash(hash: string): RepositoryLocation | null {
  const [path = '', parameters = ''] = hash.split('?', 2);
  const fullName = REPOSITORY_PATH.exec(path)?.[1];
  if (fullName === undefined) return null;
  const day = new URLSearchParams(parameters).get('day');
  return { fullName, day: day !== null && isDay(day) ? day : null };
}

/** The address of a page of the app, to share. */
export const absoluteUrl = (href: string) => `${window.location.origin}${window.location.pathname}${href}`;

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

/** The state of the history entry of a repository page: where it was opened from. */
type RepositoryEntry = {
  /** Hash of the page underneath. */
  list: string;
  /** Entries to go back to reach that page: one more for each similar repository opened from another. */
  depth: number;
};

function readRepositoryEntry(): RepositoryEntry | null {
  const state = window.history.state as Partial<RepositoryEntry> | string | null;
  return typeof state === 'object' && state?.list !== undefined && state.depth !== undefined
    ? { list: state.list, depth: state.depth }
    : null;
}

function getRepositoryHash(): string | null {
  const { hash } = window.location;
  return parseRepositoryHash(hash) && hash;
}

/** The hash of the page on display, or of the one under the repository page. */
function getListHash(): string {
  return getRepositoryHash() === null ? getHash() : (readRepositoryEntry()?.list ?? routeHref('home'));
}

/** Opens the page of a repository over the current one, or over the page of another repository. */
export function openRepository(location: RepositoryLocation) {
  const depth = getRepositoryHash() === null ? 0 : (readRepositoryEntry()?.depth ?? 0);
  navigate(repositoryHref(location), { list: getListHash(), depth: depth + 1 } satisfies RepositoryEntry);
}

/** Going back takes a moment: a second time would leave the app. */
let isClosing = false;

/** Goes back to the page underneath, whatever the number of repositories opened since. */
export function closeRepository() {
  const entry = readRepositoryEntry();
  if (isClosing || !entry) return;
  isClosing = true;
  window.addEventListener('popstate', () => (isClosing = false), { once: true });
  window.history.go(-entry.depth);
}

/** Gives a repository page opened from a link the default page underneath, to go back to. */
function insertListEntry() {
  const { hash } = window.location;
  const list = routeHref('home');
  window.history.replaceState(null, '', list);
  window.history.pushState({ list, depth: 1 } satisfies RepositoryEntry, '', hash);
}

/** Hash routing: GitHub Pages only serves the root document. */
export function useAppLocation(): AppLocation & {
  /** The repository whose page is open over the route. */
  repository: RepositoryLocation | null;
} {
  const listHash = useSyncExternalStore(subscribe, getListHash);
  const repositoryHash = useSyncExternalStore(subscribe, getRepositoryHash);

  useEffect(() => {
    if (repositoryHash !== null && !readRepositoryEntry()) insertListEntry();
  }, [repositoryHash]);

  const location = useMemo(() => parseHash(listHash), [listHash]);
  const repository = useMemo(
    () => (repositoryHash === null ? null : parseRepositoryHash(repositoryHash)),
    [repositoryHash]
  );
  return { ...location, repository };
}
