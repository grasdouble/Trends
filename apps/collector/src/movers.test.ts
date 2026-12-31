import { describe, expect, it } from 'vitest';

import type { PoolEntry } from './pool.ts';
import type { StarSnapshot } from './snapshots.ts';
import type { SweptRepository } from './sweep.ts';
import { selectMovers } from './movers.ts';

const now = new Date('2026-12-28T10:00:00Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
const swept = (id: number, stars: number, ageDays: number): SweptRepository => ({
  id,
  nodeId: `R_${id}`,
  stars,
  createdAt: daysAgo(ageDays),
});
const snapshot = (elapsedDays: number, ...stars: [number, number][]): StarSnapshot => ({
  takenAt: daysAgo(elapsedDays),
  stars,
});
const retained = (id: number, bestScore: number, overrides: Partial<PoolEntry> = {}): PoolEntry => ({
  id,
  nodeId: `R_${id}`,
  bestScore,
  lastDiscoveredAt: daysAgo(1),
  fromSweep: true,
  ...overrides,
});
const select = (input: Partial<Parameters<typeof selectMovers>[0]>) =>
  selectMovers({ swept: [], snapshots: [], previous: [], excludedIds: new Set(), now, ...input });
const ids = (entries: PoolEntry[]) => entries.map(({ id }) => id);

describe('selectMovers', () => {
  it('relies on the stars relative to the age without a snapshot', () => {
    const repositories = [swept(1, 2_000, 170), swept(2, 1_500, 10), swept(3, 300, 3), swept(4, 60, 170)];
    // 4 gains about 2 stars a week.
    expect(ids(select({ swept: repositories }))).toEqual([2, 3, 1]);
  });

  it('prefers what rose since the snapshot over what has many stars', () => {
    const repositories = [swept(1, 5_000, 20), swept(2, 400, 20), swept(3, 400, 20)];
    const previous = snapshot(1, [1, 4_990], [2, 320], [3, 400]);
    expect(ids(select({ swept: repositories, snapshots: [previous] }))).toEqual([2, 1]);
  });

  it('relates the gain to the time elapsed since the snapshot', () => {
    // 1 is new: 100 stars in a day. 2 gained 100 since the snapshot.
    const repositories = [swept(1, 100, 1), swept(2, 500, 20)];
    const select2 = (elapsedDays: number) =>
      ids(select({ swept: repositories, snapshots: [snapshot(elapsedDays, [2, 400])] }));
    expect(select2(1)).toEqual([2, 1]);
    expect(select2(5)).toEqual([1, 2]);
    // About 9 stars a week: not worth a request.
    expect(select2(80)).toEqual([1]);
  });

  it('leaves out what lost stars, unless it was trending or Emerging', () => {
    const repositories = [swept(1, 300, 60), swept(2, 300, 60), swept(3, 300, 60)];
    const previous = [retained(2, 8), retained(3, 0, { isEmerging: true })];
    const input = { swept: repositories, snapshots: [snapshot(1, [1, 320], [2, 320], [3, 320])], previous };
    expect(ids(select(input))).toEqual([2, 3]);
  });

  it('takes turns between trending and Emerging estimates, once per repository', () => {
    // 1 and 2 have the best scores but are too young or too big to be Emerging; 3 accelerates more than 4.
    const repositories = [swept(1, 900, 10), swept(2, 9_000, 90), swept(3, 160, 90), swept(4, 400, 40)];
    const previous = snapshot(1, [1, 500], [2, 8_000], [3, 150], [4, 380]);
    expect(ids(select({ swept: repositories, snapshots: [previous] }))).toEqual([2, 3, 1, 4]);
  });

  it('goes on with what previous sweeps found when the sweep failed, for up to 30 days', () => {
    const previous = [
      retained(1, 3),
      retained(2, 9),
      retained(3, 99, { lastDiscoveredAt: daysAgo(31) }),
      // Another source found it: the pool takes care of it.
      retained(4, 99, { fromSweep: undefined }),
    ];
    expect(select({ previous })).toEqual([previous[1], previous[0]]);
  });

  it('leaves out what is already measured, and marks the others as found by the sweep', () => {
    const entries = select({
      swept: [swept(1, 500, 5), swept(2, 400, 5)],
      previous: [retained(2, 7, { lastDiscoveredAt: daysAgo(3) })],
      excludedIds: new Set([1]),
    });
    expect(entries).toEqual([retained(2, 7, { lastDiscoveredAt: now.toISOString() })]);
  });

  describe('with several snapshots', () => {
    it('selects what rose early in the week and has slowed down since', () => {
      const repositories = [swept(1, 500, 100)];
      // 390 stars in a day, then 2 a day.
      const week = [100, 490, 492, 494, 496, 497, 498].map((stars, index) => snapshot(7 - index, [1, stars]));
      expect(ids(select({ swept: repositories, snapshots: week }))).toEqual([1]);
      expect(ids(select({ swept: repositories, snapshots: week.slice(-1) }))).toEqual([]);
    });

    it('takes what several rankings have once, in the same order as with a single snapshot of the day before', () => {
      const repositories = [swept(1, 900, 10), swept(2, 9_000, 90), swept(3, 160, 90), swept(4, 400, 40)];
      const snapshots = [2, 1].map((daysAgo) =>
        snapshot(
          daysAgo,
          [1, 900 - 400 * daysAgo],
          [2, 9_000 - 1_000 * daysAgo],
          [3, 160 - 10 * daysAgo],
          [4, 400 - 20 * daysAgo]
        )
      );
      expect(ids(select({ swept: repositories, snapshots }))).toEqual([2, 3, 1, 4]);
    });

    it('takes turns between the last day and the last week', () => {
      const repositories = [swept(1, 5_000, 100), swept(2, 5_000, 100), swept(3, 5_000, 100), swept(4, 5_000, 100)];
      // 1 and 2 rose in the last day, 3 and 4 a few days ago, by more.
      const snapshots = [
        snapshot(7, [1, 4_800], [2, 4_850], [3, 2_000], [4, 2_500]),
        snapshot(1, [1, 4_800], [2, 4_850], [3, 5_000], [4, 5_000]),
      ];
      expect(ids(select({ swept: repositories, snapshots }))).toEqual([1, 3, 2, 4]);
    });

    it('goes on after a gap of several days, without a snapshot older than a week', () => {
      const repositories = [swept(1, 500, 100)];
      const old = snapshot(12, [1, 100]);
      // Nothing since 4 days ago.
      expect(ids(select({ swept: repositories, snapshots: [old, snapshot(4, [1, 500])] }))).toEqual([]);
      expect(
        ids(select({ swept: repositories, snapshots: [old, snapshot(6, [1, 200]), snapshot(4, [1, 500])] }))
      ).toEqual([1]);
      // The only one there is: 233 stars a week, but 12 for the other one.
      expect(
        ids(select({ swept: [...repositories, swept(2, 120, 100)], snapshots: [snapshot(12, [1, 100], [2, 100])] }))
      ).toEqual([1]);
    });

    it('accepts the snapshot of a week ago when the collection starts a few hours later', () => {
      const snapshots = [snapshot(7.2, [1, 100]), snapshot(6.2, [1, 500])];
      expect(ids(select({ swept: [swept(1, 500, 100)], snapshots }))).toEqual([1]);
    });

    it('compares a rerun with the day before rather than with the snapshot of the same day', () => {
      const snapshots = [snapshot(1.1, [1, 400], [2, 480]), snapshot(0.1, [1, 499], [2, 480])];
      expect(ids(select({ swept: [swept(1, 500, 100), swept(2, 500, 100)], snapshots }))).toEqual([1, 2]);
    });

    it('tells from its absence that a recent repository had few stars', () => {
      const repositories = [swept(1, 900, 100), swept(2, 120, 100)];
      const snapshots = [snapshot(7, [3, 1]), snapshot(1, [1, 900], [2, 120])];
      // Both had fewer than 100 a week ago: 1 gained at least 800, 2 perhaps only 20.
      expect(ids(select({ swept: repositories, snapshots }))).toEqual([1, 2]);
      expect(ids(select({ swept: repositories, snapshots: snapshots.slice(1) }))).toEqual([]);
    });

    it('does not take a repository that a sweep could not read for one that had few stars', () => {
      // 1 was in the gap: it has not gained 9,900 stars, but 2 has gained 300.
      const repositories = [swept(1, 10_000, 170), swept(2, 5_000, 170)];
      const week = { ...snapshot(7, [2, 4_700]), hasGaps: true as const };
      const yesterday = snapshot(1, [1, 10_000], [2, 5_000]);
      expect(ids(select({ swept: repositories, snapshots: [week, yesterday] }))).toEqual([2]);
      // Without another snapshot, only its average is left.
      const young = [swept(1, 900, 100), swept(2, 400, 40)];
      const gap = { ...snapshot(1, [2, 300]), hasGaps: true as const };
      expect(ids(select({ swept: young, snapshots: [gap] }))).toEqual([2, 1]);
    });

    it('counts all the stars of a repository created since the snapshot', () => {
      const snapshots = [snapshot(7), snapshot(1, [1, 300], [2, 300])];
      expect(ids(select({ swept: [swept(1, 300, 3), swept(2, 300, 90)], snapshots }))).toEqual([1, 2]);
    });
  });

  describe('with repositories over 6 months old that are in no snapshot', () => {
    const elsewhere = snapshot(1, [99, 100]);

    it('only relies on their average, as they may have had any number of stars', () => {
      // About 470, 25 and 9 stars a week.
      const repositories = [swept(1, 1_000, 280), swept(2, 20_000, 300), swept(3, 400, 300)];
      expect(ids(select({ swept: repositories, snapshots: [elsewhere] }))).toEqual([2, 1]);
    });

    it('never takes this average for an acceleration', () => {
      // The average of 1 would count as ×3.3, against ×1.2 for 3. 4 is too big to be Emerging.
      const repositories = [swept(1, 900, 190), swept(2, 600, 60), swept(3, 520, 60), swept(4, 9_000, 90)];
      const snapshots = [snapshot(1, [2, 500], [3, 510], [4, 8_900])];
      expect(ids(select({ swept: repositories, snapshots }))).toEqual([2, 4, 3, 1]);
    });
  });
});
