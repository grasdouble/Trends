import { act } from 'react';
import { expect, it, vi } from 'vitest';

import type { TrendingRepository } from '@grasdouble/trends_core';

const REPOSITORY: TrendingRepository = {
  id: 1,
  fullName: 'owner/rising',
  url: 'https://github.com/owner/rising',
  description: null,
  language: null,
  topics: [],
  stars: 1_000,
  trends: { '7d': { gain: 100, score: 3 } },
};

it('shows all the trending repositories on a first visit, without redirecting nor storing anything', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal('fetch', (url: string) =>
    Promise.resolve(
      url.endsWith('data/trends.json')
        ? Response.json({ generatedAt: '2026-12-27T03:00:00.000Z', repositories: [REPOSITORY] })
        : new Response('', { status: 404 })
    )
  );
  document.body.innerHTML = '<div id="root"></div>';

  await act(() => import('./main.tsx'));

  expect(window.location.hash).toBe('');
  expect(document.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe('All');
  expect(document.querySelector('article h2')?.textContent).toContain('owner/rising');
  expect(localStorage.getItem('trends:user-state')).toBeNull();
});
