import type { MeasuredRepository } from '@grasdouble/trends_core';
import { computeTrendScore, EMERGING_THRESHOLDS } from '@grasdouble/trends_core';

import type { GitHubClient } from './github-client.ts';
import type { Metadata } from './metadata.ts';
import type { PoolEntry } from './pool.ts';
import type { SweptRepository } from './sweep.ts';
import { fetchMetadata } from './metadata.ts';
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

/**
 * Whether a complete sweep replaces the snapshot. A younger one stays: a second sweep of the same day would make the next
 * comparison count less than half a day as half a day.
 */
export function shouldReplaceSnapshot(previous: StarSnapshot | null, now: Date): boolean {
  return !previous || now.getTime() - Date.parse(previous.takenAt) >= MIN_ELAPSED_DAYS * DAY_MS;
}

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
};

/** Whether it was trending or **Emerging**, and not **Suspect**, when last measured. */
export const isWorthKeeping = ({ bestScore, isEmerging = false }: PoolEntry) => bestScore > 0 || isEmerging;

/**
 * The repositories of the sweep that seem worth measuring, the most promising first. Takes turns between four rankings, as their
 * values do not compare: the best estimated Trend scores and accelerations, then what the previous sweeps brought that
 * was trending or **Emerging** when last measured. The estimates only serve to choose.
 */
export function selectMovers({ swept, snapshot, previous, excludedIds, now }: MoversInput): PoolEntry[] {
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
      movers.set(entry.id, entry);
    }
  }
  return [...movers.values()];
}

/** Most movers whose metadata is read, for each one to measure: many can be **Suspect** at once. */
const MAX_EXAMINED_RATIO = 2;

export type ChosenMovers = {
  /** To measure, in this order. */
  chosen: { entry: PoolEntry; repository: MeasuredRepository['repository'] }[];
  /** Kept by a previous run, but impossible to read in this one. */
  unread: PoolEntry[];
  skippedSuspects: number;
};

/**
 * Reads the metadata of the movers until there are enough to measure, in their order. **Suspect** ones are left out, as
 * nobody sees them, except those that a previous run kept: they are measured a last time, before all others, for their flag
 * to reach the published data and the past days.
 */
export async function chooseMovers(
  github: GitHubClient,
  movers: readonly PoolEntry[],
  limit: number
): Promise<ChosenMovers> {
  const repositories: Metadata['repositories'] = new Map();
  const ineligible: Metadata['ineligible'] = new Set();
  const examine = async (entries: readonly PoolEntry[]) => {
    const metadata = await fetchMetadata(github, entries);
    for (const [id, repository] of metadata.repositories) repositories.set(id, repository);
    for (const id of metadata.ineligible) ineligible.add(id);
  };
  const isSuspect = ({ id }: PoolEntry) => repositories.get(id)?.flag?.level === 'suspect';

  const known = movers.filter(isWorthKeeping);
  await examine(known);
  const turnedSuspect = known.filter(isSuspect).slice(0, limit);

  const others: PoolEntry[] = [];
  let skippedSuspects = 0;
  const missing = () => limit - turnedSuspect.length - others.length;
  const end = Math.min(movers.length, limit * MAX_EXAMINED_RATIO);
  for (let next = 0; next < end && missing() > 0;) {
    const window = movers.slice(next, Math.min(next + missing(), end));
    next += window.length;
    await examine(window.filter((entry) => !isWorthKeeping(entry)));
    others.push(...window.filter((entry) => repositories.has(entry.id) && !isSuspect(entry)));
    skippedSuspects += window.filter((entry) => isSuspect(entry) && !isWorthKeeping(entry)).length;
  }

  return {
    chosen: [...turnedSuspect, ...others].map((entry) => ({ entry, repository: repositories.get(entry.id)! })),
    unread: known.filter(({ id }) => !repositories.has(id) && !ineligible.has(id)),
    skippedSuspects,
  };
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
