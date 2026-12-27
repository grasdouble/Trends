import { useSyncExternalStore } from 'react';

const ROUTES = ['for-you', 'all', 'saved', 'dismissed', 'settings', 'setup'] as const;

export type Route = (typeof ROUTES)[number];

export function routeHref(route: Route): string {
  return route === 'for-you' ? '#/' : `#/${route}`;
}

export function navigate(route: Route) {
  window.location.hash = routeHref(route);
}

function subscribe(listener: () => void): () => void {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}

function getRoute(): Route {
  return ROUTES.find((route) => routeHref(route) === window.location.hash) ?? 'for-you';
}

/** Hash routing: GitHub Pages only serves the root document. */
export function useRoute(): Route {
  return useSyncExternalStore(subscribe, getRoute);
}
