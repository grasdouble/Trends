import { expect, it } from 'vitest';

import type { TrendingRepository } from './repository.ts';
import { trendingRepository } from './fixtures.ts';
import { selectSimilar } from './similar.ts';
import { createUserState, dismissRepository } from './user-state.ts';

const repository = trendingRepository({ id: 1, language: 'Rust', topics: ['cli', 'tui', 'git'] });
const select = (candidates: TrendingRepository[], state = createUserState()) =>
  selectSimilar(repository, candidates, state).map(({ id }) => id);

it('prefers shared topics, then the language, then stars, and stops at 5', () => {
  const candidates = [
    trendingRepository({ id: 2 }),
    trendingRepository({ id: 3, language: 'Rust' }),
    trendingRepository({ id: 4, topics: ['git'] }),
    trendingRepository({ id: 5, language: 'rust', topics: ['git'] }),
    trendingRepository({ id: 6, language: 'Go', topics: ['CLI', 'TUI'] }),
    trendingRepository({ id: 7, topics: ['git'], stars: 5_000 }),
    repository,
  ];
  expect(select(candidates)).toEqual([6, 5, 7, 4, 3]);
  expect(select([...candidates, trendingRepository({ id: 8, topics: ['cli', 'tui', 'git'] })])).toEqual([
    8, 6, 5, 7, 4,
  ]);
});

it('leaves out Suspect, dismissed and excluded repositories', () => {
  const topics = ['cli'];
  const state = createUserState();
  const suspect = trendingRepository({ id: 2, topics, flag: { level: 'suspect', reasons: ['few-forks'] } });
  const dismissed = trendingRepository({ id: 3, topics });
  const excluded = trendingRepository({ id: 4, topics, language: 'PHP' });
  const caution = trendingRepository({ id: 5, topics, flag: { level: 'caution', reasons: ['few-forks'] } });
  expect(
    select([suspect, dismissed, excluded, caution], {
      ...dismissRepository(state, dismissed),
      profile: { ...state.profile, exclusions: { languages: ['php'], topics: [] } },
    })
  ).toEqual([5]);
});

it('finds nothing without topics nor language', () => {
  expect(selectSimilar(trendingRepository({ id: 9 }), [repository], createUserState())).toEqual([]);
});
