import { expect, it } from 'vitest';

import type { TrendingQuery } from './routing.ts';
import {
  EMPTY_QUERY,
  howItWorksHref,
  parseHash,
  parseHowItWorksHash,
  parseRepositoryHash,
  repositoryHref,
  trendingHref,
} from './routing.ts';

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

it('has a day but no window in Emerging', () => {
  const filters = { language: 'Rust', topics: ['cli'] };
  const href = trendingHref('emerging', { window: '24h', day: '2026-12-25', search: 'fast', filters });
  expect(href).toBe('#/emerging?day=2026-12-25&search=fast&language=Rust&topic=cli');
  expect(parseHash('#/emerging?window=24h&day=2026-12-25')).toEqual({
    route: 'emerging',
    query: { ...EMPTY_QUERY, day: '2026-12-25' },
  });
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

it.each([null, '2026-12-25'])('reads back the address of a repository page, with the past day %s', (day) => {
  const location = { fullName: 'Some-Owner_1/.name-1.x_y', day };
  expect(parseRepositoryHash(repositoryHref(location))).toEqual(location);
});

it('leaves out what is invalid in the address of a repository page', () => {
  expect(parseRepositoryHash('#/repo/a/b?day=2026-02-30&saved=1')).toEqual({ fullName: 'a/b', day: null });
});

it.each([
  '#/repo/',
  '#/repo/owner',
  '#/repo/owner/',
  '#/repo/owner/..',
  '#/repo/owner/.',
  '#/repo/owner/name/issues',
  '#/repo/-owner/name',
  '#/repo/owner/na%2Fme',
  '#/repo/owner/<b>',
  `#/repo/${'a'.repeat(40)}/name`,
  `#/repo/owner/${'a'.repeat(101)}`,
  '#/repo/https://evil.example/x',
  '#/all',
])('takes "%s" for no repository', (hash) => {
  expect(parseRepositoryHash(hash)).toBeNull();
});

it('reads back the address of How it works, and leaves out an unknown section', () => {
  for (const section of [null, 'emerging'] as const) {
    expect(parseHowItWorksHash(howItWorksHref(section))).toEqual({ section });
  }
  expect(parseHowItWorksHash('#/how-it-works?section=nowhere')).toEqual({ section: null });
  expect(parseHowItWorksHash('#/how-it-works/more')).toBeNull();
});
