import { expect, it } from 'vitest';

import { buildTrendsData } from './trends-data.ts';

const now = new Date('2026-12-27T12:00:00Z');
const saturday = (stars: number) => [
  { week: Date.parse('2026-12-20T00:00:00Z') / 1000, total: stars, days: [0, 0, 0, 0, 0, 0, stars] },
];
const repository = (id: number) => ({
  id,
  fullName: `owner/${id}`,
  url: `https://github.com/owner/${id}`,
  description: 'A repository',
  language: 'TypeScript',
  topics: ['cli'],
  stars: 425,
  createdOn: '2026-12-01',
});

it('publishes only repositories trending in at least one window', () => {
  const data = buildTrendsData(
    [
      { repository: repository(1), history: saturday(19) },
      { repository: repository(2), history: saturday(25) },
    ],
    now
  );
  expect(data).toEqual({
    generatedAt: '2026-12-27T12:00:00.000Z',
    repositories: [
      {
        ...repository(2),
        trends: { '24h': { gain: 25, score: 1.25 } },
        dailyStars: [...Array<number>(29).fill(0), 25],
      },
    ],
    emerging: [],
  });
});

it('publishes Emerging repositories apart, trending or not', () => {
  const old = (id: number) => ({ ...repository(id), createdOn: '2026-01-01' });
  // In the middle of the week, for the last day not to be trending on its own.
  const spread = [{ week: Date.parse('2026-12-20T00:00:00Z') / 1000, total: 30, days: [15, 15, 0, 0, 0, 0, 0] }];
  const { repositories, emerging } = buildTrendsData(
    [
      { repository: old(1), history: spread },
      { repository: old(2), history: saturday(60) },
    ],
    now
  );
  expect(repositories.map(({ id }) => id)).toEqual([2]);
  expect(emerging?.map(({ id }) => id)).toEqual([1, 2]);
  expect(emerging?.[0]).toEqual({
    ...old(1),
    emerging: { gain: 30, usual: 0, acceleration: 3 },
    dailyStars: [...Array<number>(23).fill(0), 15, 15, 0, 0, 0, 0, 0],
  });
});
