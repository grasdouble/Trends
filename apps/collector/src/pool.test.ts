import { describe, expect, it } from 'vitest';

import type { PoolEntry } from './pool.ts';
import { selectPool } from './pool.ts';

const now = new Date('2026-12-28T03:00:00Z');
const candidate = (id: number) => ({ id, nodeId: `R_${id}` });
const entry = (id: number, bestScore: number, lastDiscoveredAt = '2026-12-27T03:00:00.000Z'): PoolEntry => ({
  ...candidate(id),
  bestScore,
  lastDiscoveredAt,
});
const ids = (pool: PoolEntry[]) => pool.map(({ id }) => id);

describe('selectPool', () => {
  it('puts discoveries first in source order, then retained entries by descending score', () => {
    const previous = [entry(1, 2), entry(2, 9), entry(3, 5)];
    expect(ids(selectPool({ discovered: [candidate(8), candidate(7)], previous, now, limit: 10 }))).toEqual([
      8, 7, 2, 3, 1,
    ]);
  });

  it('drops the lowest priorities over the limit', () => {
    const previous = [entry(1, 2), entry(2, 9)];
    const discovered = [candidate(8), candidate(7)];
    expect(ids(selectPool({ discovered, previous, now, limit: 3 }))).toEqual([8, 7, 2]);
    expect(ids(selectPool({ discovered, previous, now, limit: 1 }))).toEqual([8]);
  });

  it('keeps one entry per id, refreshing its discovery date but not losing its score', () => {
    const pool = selectPool({ discovered: [candidate(1), candidate(1)], previous: [entry(1, 4)], now, limit: 10 });
    expect(pool).toEqual([entry(1, 4, now.toISOString())]);
  });

  it('retains Emerging entries before the others, whatever their score, but after the discoveries', () => {
    const previous = [entry(1, 99), { ...entry(2, 0), isEmerging: true }, entry(3, 50)];
    expect(ids(selectPool({ discovered: [candidate(8)], previous, now, limit: 2 }))).toEqual([8, 2]);
    expect(ids(selectPool({ discovered: [candidate(8)], previous, now, limit: 4 }))).toEqual([8, 2, 1, 3]);
  });

  it('forgets Emerging entries not discovered for more than 30 days too', () => {
    const kept = { ...entry(1, 0, '2026-11-28T03:00:00.000Z'), isEmerging: true };
    const forgotten = { ...entry(2, 0, '2026-11-28T02:59:59.999Z'), isEmerging: true };
    expect(ids(selectPool({ discovered: [], previous: [kept, forgotten], now, limit: 10 }))).toEqual([1]);
  });

  it('forgets entries not discovered for more than 30 days, whatever their score', () => {
    const previous = [entry(1, 1, '2026-11-28T03:00:00.000Z'), entry(2, 99, '2026-11-28T02:59:59.999Z')];
    expect(ids(selectPool({ discovered: [], previous, now, limit: 10 }))).toEqual([1]);
  });
});
