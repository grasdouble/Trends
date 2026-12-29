import { describe, expect, it } from 'vitest';

import type { Filters } from './filters.ts';
import { narrowRecommendations, NO_FILTERS, toggleLanguage, toggleTopic } from './filters.ts';
import { trendingRepository } from './fixtures.ts';
import { rankTrending } from './recommendations.ts';

const recommendations = rankTrending(
  [
    trendingRepository({ id: 1, fullName: 'acme/Rocket', language: 'Rust', topics: ['cli', 'machine-learning'] }),
    trendingRepository({ id: 2, description: 'A fast ROCKET simulator', language: 'Go', topics: ['cli'] }),
    trendingRepository({ id: 3, language: 'Rust', topics: ['space'] }),
    trendingRepository({ id: 4 }),
  ],
  '7d'
);

const ranks = (search: string, filters: Partial<Filters> = {}) =>
  narrowRecommendations(recommendations, search, { ...NO_FILTERS, ...filters }).map(({ rank }) => rank);

describe('narrowRecommendations', () => {
  it.each([
    ['the full name', 'acme/rock', [1]],
    ['the name and the description, ignoring case', 'rocket', [1, 2]],
    ['a topic', 'SPACE', [3]],
    ['every word, wherever each one is', 'learning  rocket', [1]],
    ['nothing when a word is missing', 'rocket space', []],
    ['everything when blank', '  ', [1, 2, 3, 4]],
    ['plain text, not a pattern', '.*', []],
  ])('searches %s, with the ranks of the whole view', (_, search, expected) => {
    expect(ranks(search)).toEqual(expected);
  });

  it('requires every filter and the search together, ignoring case', () => {
    expect(ranks('', { language: 'rust' })).toEqual([1, 3]);
    expect(ranks('', { language: 'Rust', topics: ['CLI'] })).toEqual([1]);
    expect(ranks('', { topics: ['cli', 'space'] })).toEqual([]);
    expect(ranks('simulator', { topics: ['cli'] })).toEqual([2]);
  });

  it('matches a whole language or topic only', () => {
    expect(ranks('', { language: 'Rus' })).toEqual([]);
    expect(ranks('', { topics: ['machine'] })).toEqual([]);
  });
});

describe('toggling a filter', () => {
  it('replaces the language, and removes it the second time', () => {
    const go = toggleLanguage({ language: 'Rust', topics: ['cli'] }, 'Go');
    expect(go).toEqual({ language: 'Go', topics: ['cli'] });
    expect(toggleLanguage(go, 'go')).toEqual({ language: null, topics: ['cli'] });
  });

  it('adds up topics, and removes one the second time', () => {
    const both = toggleTopic(toggleTopic(NO_FILTERS, 'cli'), 'space');
    expect(both.topics).toEqual(['cli', 'space']);
    expect(toggleTopic(both, 'CLI').topics).toEqual(['space']);
  });
});
