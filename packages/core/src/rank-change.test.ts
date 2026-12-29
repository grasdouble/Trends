import { expect, it } from 'vitest';

import { trendingRepository } from './fixtures.ts';
import { createRankComparer } from './rank-change.ts';
import { rankTrending } from './recommendations.ts';

it('compares a rank with the one of the same repository, even renamed, in the previous ranking', () => {
  const previous = rankTrending(
    [1, 2, 3].map((id) => trendingRepository({ id, fullName: `former/${id}` })),
    '7d'
  );
  const compare = createRankComparer(previous);
  expect(compare(3, 1)).toBe(2);
  expect(compare(1, 4)).toBe(-3);
  expect(compare(2, 2)).toBe(0);
  expect(compare(4, 3)).toBe('new');
});
