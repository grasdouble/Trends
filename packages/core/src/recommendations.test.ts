import { describe, expect, it } from 'vitest';

import type { Profile } from './profile.ts';
import type { Recommendation } from './recommendations.ts';
import { trendingRepository } from './fixtures.ts';
import { DEFAULT_PROFILE } from './profile.ts';
import { onlySuspects, rankTrending, selectAll, selectForYou, withoutSuspects } from './recommendations.ts';

const ids = (recommendations: Recommendation[]) => recommendations.map(({ repository }) => repository.id);
const withScore = (id: number, score: number) => trendingRepository({ id, trends: { '7d': { gain: 50, score } } });
const state = (profile: Partial<Profile>, dismissed = [] as ReturnType<typeof trendingRepository>[]) => ({
  profile: { ...DEFAULT_PROFILE, ...profile },
  dismissed,
});

describe('rankTrending', () => {
  it('ranks by descending score and breaks ties the same way whatever the input order', () => {
    const repositories = [withScore(3, 2), withScore(1, 1), withScore(2, 2), withScore(4, 5)];
    expect(ids(rankTrending(repositories, '7d'))).toEqual([4, 2, 3, 1]);
    expect(ids(rankTrending(repositories.toReversed(), '7d'))).toEqual([4, 2, 3, 1]);
  });

  it('leaves out repositories not trending in the window', () => {
    const daily = trendingRepository({ id: 1, trends: { '24h': { gain: 20, score: 9 } } });
    expect(rankTrending([daily, withScore(2, 1)], '7d')).toEqual([
      { repository: withScore(2, 1), trend: { gain: 50, score: 1 } },
    ]);
  });
});

const repositories = [
  trendingRepository({ id: 1, language: 'TypeScript', topics: ['react'] }),
  trendingRepository({ id: 2, language: 'Rust', topics: ['cli', 'terminal'] }),
  trendingRepository({ id: 3, language: null, topics: ['react', 'crypto'] }),
  trendingRepository({ id: 4, language: null, topics: [] }),
];

describe('selectAll', () => {
  it('shows every trending repository without exclusions, whatever the tastes', () => {
    expect(ids(selectAll(repositories, '7d', state({ tastes: { languages: ['Rust'], topics: [] } })))).toEqual([
      1, 2, 3, 4,
    ]);
  });

  it('removes excluded languages and topics, ignoring case', () => {
    const exclusions = { languages: ['typescript'], topics: ['CRYPTO'] };
    expect(ids(selectAll(repositories, '7d', state({ exclusions })))).toEqual([2, 4]);
  });

  it('removes dismissed repositories by id, even once renamed', () => {
    const dismissed = [trendingRepository({ id: 2, fullName: 'former-owner/former-name' })];
    expect(ids(selectAll(repositories, '7d', state({}, dismissed)))).toEqual([1, 3, 4]);
  });
});

describe('withoutSuspects', () => {
  it('removes Suspect repositories only, and keeps the ranking', () => {
    const flagged = [
      trendingRepository({ id: 1, flag: { level: 'suspect', reasons: ['few-forks', 'few-watchers', 'new-owner'] } }),
      trendingRepository({ id: 2, flag: { level: 'caution', reasons: ['few-forks', 'new-owner'] } }),
      trendingRepository({ id: 3 }),
    ];
    const all = selectAll(flagged, '7d', state({}));
    expect(ids(all)).toEqual([1, 2, 3]);
    expect(ids(withoutSuspects(all))).toEqual([2, 3]);
  });
});

describe('onlySuspects', () => {
  it('keeps Suspect repositories only, and keeps the ranking', () => {
    const flagged = [
      trendingRepository({ id: 1, flag: { level: 'suspect', reasons: ['few-forks', 'few-watchers', 'new-owner'] } }),
      trendingRepository({ id: 2, flag: { level: 'caution', reasons: ['few-forks', 'new-owner'] } }),
      trendingRepository({ id: 3, flag: { level: 'suspect', reasons: ['few-forks', 'few-watchers'] } }),
      trendingRepository({ id: 4 }),
    ];
    expect(ids(onlySuspects(selectAll(flagged, '7d', state({}))))).toEqual([1, 3]);
  });
});

describe('selectForYou', () => {
  it('is empty without tastes', () => {
    expect(selectForYou(repositories, '7d', state({}))).toEqual([]);
  });

  it('matches any preferred language or topic, ignoring case, without changing the ranking', () => {
    const tastes = { languages: ['RUST'], topics: ['React'] };
    expect(ids(selectForYou(repositories, '7d', state({ tastes })))).toEqual([1, 2, 3]);
  });

  it('never shows excluded or dismissed repositories, even when they match tastes', () => {
    const tastes = { languages: ['Rust'], topics: ['react'] };
    const exclusions = { languages: [], topics: ['crypto'] };
    const dismissed = [trendingRepository({ id: 1 })];
    expect(ids(selectForYou(repositories, '7d', state({ tastes, exclusions }, dismissed)))).toEqual([2]);
  });
});
