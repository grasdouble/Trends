import { computeTrendScore, EMERGING_THRESHOLDS } from '@grasdouble/trends_core';

import type { PoolEntry } from './pool.ts';
import type { SweptRepository } from './sweep.ts';
import { isRetained } from './pool.ts';

const DAY_MS = 86_400_000;
const WEEK_DAYS = 7;
/** Over a shorter time, a handful of stars would pass for a fast rise. */
const MIN_ELAPSED_DAYS = 0.5;
/** Least weekly gain of an **Emerging** repository. The floors of the windows are not lower. */
const MIN_WEEKLY_GAIN = EMERGING_THRESHOLDS.minUsual * EMERGING_THRESHOLDS.minAcceleration;

/** Stars of the repositories of the last complete sweep, persisted in `stars.json` between runs. */
export type StarSnapshot = {
  /** ISO 8601 date-time. */
  takenAt: string;
  /** By ascending id. */
  stars: [id: number, stars: number][];
};

export function takeSnapshot(swept: readonly SweptRepository[], now: Date): StarSnapshot {
  return {
    takenAt: now.toISOString(),
    stars: swept.map(({ id, stars }): [number, number] => [id, stars]).sort(([a], [b]) => a - b),
  };
}

type MoversInput = {
  swept: readonly SweptRepository[];
  snapshot: StarSnapshot | null;
  previous: readonly PoolEntry[];
  /** Repositories that are already measured. */
  excludedIds: ReadonlySet<number>;
  now: Date;
  limit: number;
};

/**
 * The repositories of the sweep worth measuring, the most promising first. Takes turns between four rankings, as their
 * values do not compare: the best estimated Trend scores and accelerations, then what the previous sweeps brought that
 * was trending or **Emerging** when last measured. The estimates only serve to choose.
 */
export function selectMovers({ swept, snapshot, previous, excludedIds, now, limit }: MoversInput): PoolEntry[] {
  const previousById = new Map(previous.map((entry) => [entry.id, entry]));
  const estimates = estimateGains(swept, snapshot, now);
  const found = new Map(
    swept.map(({ id, nodeId }): [number, PoolEntry] => [
      id,
      { bestScore: 0, ...previousById.get(id), id, nodeId, lastDiscoveredAt: now.toISOString(), fromSweep: true },
    ])
  );
  const retained = previous
    .filter((entry) => entry.fromSweep && isRetained(entry, now))
    .map((entry) => found.get(entry.id) ?? entry);

  const rankBy = (value: (estimate: Estimate) => number) =>
    estimates
      .map((estimate) => ({ id: estimate.id, value: value(estimate) }))
      .filter((ranked) => ranked.value > 0)
      .sort((a, b) => b.value - a.value || a.id - b.id)
      .map(({ id }) => found.get(id)!);
  const byScore = retained.toSorted((a, b) => b.bestScore - a.bestScore || a.id - b.id);
  const rankings = [
    rankBy(({ score }) => score),
    rankBy(({ acceleration }) => acceleration),
    byScore.filter(({ bestScore }) => bestScore > 0),
    byScore.filter(({ isEmerging }) => isEmerging),
  ];

  const movers = new Map<number, PoolEntry>();
  const longest = Math.max(...rankings.map(({ length }) => length));
  for (let rank = 0; rank < longest; rank++) {
    for (const ranking of rankings) {
      const entry = ranking[rank];
      if (!entry || excludedIds.has(entry.id)) continue;
      if (movers.size === limit) return [...movers.values()];
      movers.set(entry.id, entry);
    }
  }
  return [...movers.values()];
}

/** `acceleration` is 0 for a repository that cannot be **Emerging**. */
type Estimate = { id: number; score: number; acceleration: number };

/**
 * Estimates the last week from the stars gained since the snapshot, relative to the time elapsed, or since the creation
 * for a repository that is not in it. Leaves out those that rise too slowly.
 */
function estimateGains(swept: readonly SweptRepository[], snapshot: StarSnapshot | null, now: Date): Estimate[] {
  const previousStars = new Map(snapshot?.stars);
  const daysSince = (date: string) => (now.getTime() - Date.parse(date)) / DAY_MS;
  const elapsedDays = snapshot ? Math.max(daysSince(snapshot.takenAt), MIN_ELAPSED_DAYS) : 0;

  const estimates: Estimate[] = [];
  for (const { id, stars, createdAt } of swept) {
    const ageDays = Math.max(daysSince(createdAt), 1);
    const before = previousStars.get(id);
    const dailyGain = before === undefined ? stars / ageDays : (stars - before) / elapsedDays;
    const weeklyGain = Math.min(dailyGain * Math.min(WEEK_DAYS, ageDays), stars);
    if (weeklyGain < MIN_WEEKLY_GAIN) continue;

    const starsAtStart = stars - weeklyGain;
    const canBeEmerging =
      ageDays >= EMERGING_THRESHOLDS.minAgeDays && starsAtStart < EMERGING_THRESHOLDS.maxStarsAtStart;
    // Without a snapshot nothing tells what is usual: this is then the highest acceleration it can have.
    const usualWeek = before === undefined ? 0 : (before / Math.max(ageDays - elapsedDays, 1)) * WEEK_DAYS;
    estimates.push({
      id,
      score: computeTrendScore(weeklyGain, starsAtStart),
      acceleration: canBeEmerging ? weeklyGain / Math.max(usualWeek, EMERGING_THRESHOLDS.minUsual) : 0,
    });
  }
  return estimates;
}
