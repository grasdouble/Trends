import { expect, it } from 'vitest';

import type { TrendingQuery } from './routing.ts';
import { EMPTY_QUERY, parseHash, trendingHref } from './routing.ts';

it('reads back everything it writes in a link', () => {
  const query: TrendingQuery = {
    window: '24h',
    day: '2026-12-25',
    search: 'a&b=c #1 + 100% é ',
    filters: { language: 'C++', topics: ['c#', 'machine-learning'] },
  };
  expect(parseHash(trendingHref('all', query))).toEqual({ route: 'all', query });
});

it('keeps the plain routes', () => {
  expect(trendingHref('for-you', EMPTY_QUERY)).toBe('#/for-you');
  expect(parseHash('')).toEqual({ route: 'home', query: EMPTY_QUERY });
  expect(parseHash('#/')).toEqual({ route: 'home', query: EMPTY_QUERY });
  expect(parseHash('#/saved')).toEqual({ route: 'saved', query: EMPTY_QUERY });
  expect(parseHash('#/nowhere')).toEqual({ route: 'home', query: EMPTY_QUERY });
});

it('has neither window nor day in Emerging', () => {
  const filters = { language: 'Rust', topics: ['cli'] };
  const href = trendingHref('emerging', { window: '24h', day: '2026-12-25', search: 'fast', filters });
  expect(href).toBe('#/emerging?search=fast&language=Rust&topic=cli');
  expect(parseHash('#/emerging?window=24h&day=2026-12-25')).toEqual({ route: 'emerging', query: EMPTY_QUERY });
});

it.each([
  'window=2d',
  'window=',
  'day=yesterday',
  'day=2026-13-01',
  'day=2026-02-30',
  'day=2026-12-25T00:00:00Z',
  'language=&topic=&search=',
  'language=%20&topic=%20',
  'profile=1&saved=2',
  '%E0%A4%A&&=',
])('ignores the invalid parameters of "%s"', (parameters) => {
  expect(parseHash(`#/all?${parameters}`)).toEqual({ route: 'all', query: EMPTY_QUERY });
});

it('keeps the valid parameters next to invalid ones, and each topic once', () => {
  expect(parseHash('#/?window=7D&day=2026-12-25&topic=cli&topic=CLI&topic=tui').query).toEqual({
    ...EMPTY_QUERY,
    day: '2026-12-25',
    filters: { language: null, topics: ['cli', 'tui'] },
  });
});
