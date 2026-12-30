import { describe, expect, it } from 'vitest';

import type { EmergingRepository } from './repository.ts';
import { computeAcceleration, selectEmerging } from './emerging.ts';
import { DEFAULT_PROFILE } from './profile.ts';

// A Sunday: the weeks of GitHub are then the 7-day blocks.
const now = new Date('2026-12-27T12:00:00Z');
const LAST_WEEK = Date.parse('2026-12-20T00:00:00Z') / 1000;
const OLD = '2020-01-01';

/** @param gains of the last week, then of the ones before, each on the last day of its week */
const weekly = (...gains: number[]) =>
  gains.map((total, index) => ({
    week: LAST_WEEK - index * 7 * 86_400,
    total,
    days: [0, 0, 0, 0, 0, 0, total],
  }));
const compute = (stars: number, createdOn: string, ...gains: number[]) =>
  computeAcceleration({ stars, createdOn }, weekly(...gains), now);

describe('computeAcceleration', () => {
  it('divides the last 7 complete days by the median of the 8 weeks before', () => {
    expect(compute(900, OLD, 100, 10, 90, 20, 80, 30, 34, 26, 28)).toEqual({
      gain: 100,
      usual: 29,
      acceleration: 100 / 29,
    });
    // The ninth week before is too old to count.
    expect(compute(900, OLD, 100, 20, 20, 20, 20, 30, 30, 30, 30, 1_000)?.usual).toBe(25);
  });

  it('follows the day rules of the windows: the days still open are left out', () => {
    const [last, ...before] = weekly(40, 10);
    const open = { week: LAST_WEEK + 7 * 86_400, total: 500, days: [500, 0, 0, 0, 0, 0, 0] };
    const measure = (time: string) =>
      computeAcceleration({ stars: 900, createdOn: OLD }, [open, last!, ...before], new Date(time));
    expect(measure('2026-12-28T08:59:59.999Z')?.gain).toBe(40);
    expect(measure('2026-12-28T09:00:00Z')?.gain).toBe(540);
  });

  it('requires 30 days since the creation', () => {
    expect(compute(500, '2026-11-27', 100)).toBeDefined();
    expect(compute(500, '2026-11-28', 100)).toBeUndefined();
  });

  it('requires fewer than 1,000 stars 7 days ago', () => {
    expect(compute(1_099, OLD, 100)).toBeDefined();
    expect(compute(1_100, OLD, 100)).toBeUndefined();
  });

  it('requires an acceleration of 2', () => {
    expect(compute(500, OLD, 40, ...Array<number>(8).fill(20))?.acceleration).toBe(2);
    expect(compute(500, OLD, 39, ...Array<number>(8).fill(20))).toBeUndefined();
  });

  it('counts a usual week as at least 10 stars, but tells the real one', () => {
    expect(compute(500, OLD, 20)).toEqual({ gain: 20, usual: 0, acceleration: 2 });
    expect(compute(500, OLD, 19)).toBeUndefined();
    expect(compute(500, OLD, 30, ...Array<number>(8).fill(9))).toEqual({ gain: 30, usual: 9, acceleration: 3 });
  });

  it('does not count the weeks before the creation: steady stars since then are not an acceleration', () => {
    // 8 weeks with zeros would have a median of 0.
    expect(compute(400, '2026-11-27', 100, 100, 100, 100)).toBeUndefined();
  });

  it('only counts full weeks since the creation, whether their number is odd or even', () => {
    // From November 29, December 6 and December 13.
    expect(compute(500, '2026-11-27', 100, 10, 30, 20)?.usual).toBe(20);
    // And from November 22, the day after the creation.
    expect(compute(500, '2026-11-21', 100, 10, 30, 20, 40)?.usual).toBe(25);
    // The day of the creation is not a full one, nor then its week.
    expect(compute(500, '2026-11-22', 100, 10, 30, 20, 40)?.usual).toBe(20);
  });
});

describe('selectEmerging', () => {
  const repository = (id: number, acceleration: number, details: Partial<EmergingRepository> = {}) => ({
    id,
    fullName: `owner/${id}`,
    url: `https://github.com/owner/${id}`,
    description: null,
    language: null,
    topics: [],
    stars: 500,
    emerging: { gain: 100, usual: 10, acceleration },
    ...details,
  });
  const ids = (view: { repository: EmergingRepository }[]) => view.map(({ repository: { id } }) => id);

  it('sorts by descending acceleration, then id, whatever the tastes', () => {
    const profile = { ...DEFAULT_PROFILE, tastes: { languages: ['Rust'], topics: [] } };
    const repositories = [repository(3, 2), repository(2, 5), repository(1, 2)];
    expect(ids(selectEmerging(repositories, { profile, dismissed: [] }))).toEqual([2, 1, 3]);
  });

  it('leaves out excluded and dismissed repositories', () => {
    const profile = { ...DEFAULT_PROFILE, exclusions: { languages: ['rust'], topics: ['crypto'] } };
    const repositories = [
      repository(1, 2, { language: 'Rust' }),
      repository(2, 2, { topics: ['crypto'] }),
      repository(3, 2),
      repository(4, 2),
    ];
    expect(ids(selectEmerging(repositories, { profile, dismissed: [repository(3, 2)] }))).toEqual([4]);
  });
});
