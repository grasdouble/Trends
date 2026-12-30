import { expect, it } from 'vitest';

import type { Flag } from './flag.ts';
import type { EmergingRepository } from './repository.ts';
import { PUBLISHED_LIMITS } from './collection.ts';
import { trendingRepository } from './fixtures.ts';
import { buildTrendsData, capTrendsData } from './trends-data.ts';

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

const suspect: { flag: Flag } = {
  flag: { level: 'suspect', reasons: ['few-forks', 'few-watchers', 'new-owner'] },
};
const range = (from: number, length: number) => Array.from({ length }, (_, index) => from + index);

it('caps the Trending repositories to the best of every window, with the Suspect ones on top', () => {
  const inWindow = (window: '24h' | '30d', firstId: number, topScore: number) =>
    range(0, PUBLISHED_LIMITS.trending).map((rank) =>
      trendingRepository({ id: firstId + rank, trends: { [window]: { gain: 500, score: topScore - rank / 1000 } } })
    );
  // Every score over 30 days is higher than those over 24 hours.
  const day = inWindow('24h', 1, 10);
  const month = inWindow('30d', 10_001, 100);
  // The best score and the worst one.
  const suspects = [
    trendingRepository({ id: 20_001, ...suspect, trends: { '30d': { gain: 9_999, score: 999 } } }),
    trendingRepository({ id: 20_002, ...suspect, trends: { '30d': { gain: 150, score: 0.1 } } }),
  ];
  const { repositories } = capTrendsData({ generatedAt: '', repositories: [...month, ...suspects, ...day] });
  const half = PUBLISHED_LIMITS.trending / 2;
  expect(repositories.map(({ id }) => id)).toEqual([...range(10_001, half), 20_001, 20_002, ...range(1, half)]);
});

it('caps the Emerging repositories to the highest accelerations, with the Suspect ones on top', () => {
  const emerging = (id: number, acceleration: number, overrides = {}): EmergingRepository => {
    const { trends: _, ...repository } = trendingRepository({ id, ...overrides });
    return { ...repository, emerging: { gain: 40, usual: 10, acceleration } };
  };
  const { emerging: kept } = capTrendsData({
    generatedAt: '',
    repositories: [],
    emerging: [
      emerging(9_001, 2, suspect),
      ...range(1, PUBLISHED_LIMITS.emerging + 1).map((id) => emerging(id, 2 + id)),
      emerging(9_002, 9_999, suspect),
    ],
  });
  expect(kept?.map(({ id }) => id)).toEqual([9_001, ...range(2, PUBLISHED_LIMITS.emerging), 9_002]);
});
