import { expect, it } from 'vitest';

import type { Repository } from './repository.ts';
import { buildTrendsData } from './trends-data.ts';

const now = new Date('2026-12-27T12:00:00Z');
const saturday = (stars: number) => [
  { week: Date.parse('2026-12-20T00:00:00Z') / 1000, total: stars, days: [0, 0, 0, 0, 0, 0, stars] },
];
const repository = (id: number): Repository => ({
  id,
  fullName: `owner/${id}`,
  url: `https://github.com/owner/${id}`,
  description: 'A repository',
  language: 'TypeScript',
  topics: ['cli'],
  stars: 425,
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
  });
});
