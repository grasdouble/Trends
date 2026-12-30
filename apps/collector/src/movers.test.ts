import { describe, expect, it } from 'vitest';

import type { StarSnapshot } from './movers.ts';
import type { PoolEntry } from './pool.ts';
import type { SweptRepository } from './sweep.ts';
import { selectMovers, shouldReplaceSnapshot, takeSnapshot } from './movers.ts';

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
  selectMovers({ swept: [], snapshot: null, previous: [], excludedIds: new Set(), now, ...input });
const ids = (entries: PoolEntry[]) => entries.map(({ id }) => id);

describe('shouldReplaceSnapshot', () => {
  const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();
  const previous = (takenAt: string): StarSnapshot => ({ takenAt, stars: [] });

  it('replaces a missing snapshot', () => {
    expect(shouldReplaceSnapshot(null, now)).toBe(true);
  });

  it('keeps a snapshot younger than 12 hours', () => {
    expect(shouldReplaceSnapshot(previous(hoursAgo(11.99)), now)).toBe(false);
  });

  it('replaces a snapshot 12 hours old', () => {
    expect(shouldReplaceSnapshot(previous(hoursAgo(12)), now)).toBe(true);
  });
});

describe('selectMovers', () => {
  it('relies on the stars relative to the age without a snapshot', () => {
    const repositories = [swept(1, 2_000, 170), swept(2, 1_500, 10), swept(3, 300, 3), swept(4, 60, 170)];
    // 4 gains about 2 stars a week.
    expect(ids(select({ swept: repositories }))).toEqual([2, 3, 1]);
  });

  it('prefers what rose since the snapshot over what has many stars', () => {
    const repositories = [swept(1, 5_000, 20), swept(2, 400, 20), swept(3, 400, 20)];
    const previous = snapshot(1, [1, 4_990], [2, 320], [3, 400]);
    expect(ids(select({ swept: repositories, snapshot: previous }))).toEqual([2, 1]);
  });

  it('relates the gain to the time elapsed since the snapshot', () => {
    // 1 is new: 100 stars in a day. 2 gained 100 since the snapshot.
    const repositories = [swept(1, 100, 1), swept(2, 500, 20)];
    const select2 = (elapsedDays: number) =>
      ids(select({ swept: repositories, snapshot: snapshot(elapsedDays, [2, 400]) }));
    expect(select2(1)).toEqual([2, 1]);
    expect(select2(5)).toEqual([1, 2]);
    // About 9 stars a week: not worth a request.
    expect(select2(80)).toEqual([1]);
  });

  it('leaves out what lost stars, unless it was trending or Emerging', () => {
    const repositories = [swept(1, 300, 60), swept(2, 300, 60), swept(3, 300, 60)];
    const previous = [retained(2, 8), retained(3, 0, { isEmerging: true })];
    const input = { swept: repositories, snapshot: snapshot(1, [1, 320], [2, 320], [3, 320]), previous };
    expect(ids(select(input))).toEqual([2, 3]);
  });

  it('takes turns between trending and Emerging estimates, once per repository', () => {
    // 1 and 2 have the best scores but are too young or too big to be Emerging; 3 accelerates more than 4.
    const repositories = [swept(1, 900, 10), swept(2, 9_000, 90), swept(3, 160, 90), swept(4, 400, 40)];
    const previous = snapshot(1, [1, 500], [2, 8_000], [3, 150], [4, 380]);
    expect(ids(select({ swept: repositories, snapshot: previous }))).toEqual([2, 3, 1, 4]);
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
});

it('takes a compact snapshot in a stable order', () => {
  expect(takeSnapshot([swept(2, 60, 5), swept(1, 70, 5)], now)).toEqual({
    takenAt: '2026-12-28T10:00:00.000Z',
    stars: [
      [1, 70],
      [2, 60],
    ],
  });
});
