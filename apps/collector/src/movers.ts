import type { MeasuredRepository } from '@grasdouble/trends_core';
import { computeTrendScore, EMERGING_THRESHOLDS, SWEEP_TIERS } from '@grasdouble/trends_core';

import type { GitHubClient } from './github-client.ts';
import type { Metadata } from './metadata.ts';
import type { PoolEntry } from './pool.ts';
import type { StarSnapshot } from './snapshots.ts';
import type { SweptRepository } from './sweep.ts';
import { fetchMetadata } from './metadata.ts';
import { isRetained } from './pool.ts';
import { daysBetween, isWithinWeek, MIN_ELAPSED_DAYS } from './snapshots.ts';

const WEEK_DAYS = 7;
/** Least weekly gain of an **Emerging** repository. The floors of the windows are not lower. */
const MIN_WEEKLY_GAIN = EMERGING_THRESHOLDS.minUsual * EMERGING_THRESHOLDS.minAcceleration;

type MoversInput = {
  swept: readonly SweptRepository[];
  /** Oldest first. */
  snapshots: readonly StarSnapshot[];
  previous: readonly PoolEntry[];
  /** Repositories that are already measured. */
  excludedIds: ReadonlySet<number>;
  now: Date;
};

/** Whether it was trending or **Emerging**, and not **Suspect**, when last measured. */
export const isWorthKeeping = ({ bestScore, isEmerging = false }: PoolEntry) => bestScore > 0 || isEmerging;

/**
 * The repositories of the sweep that seem worth measuring, the most promising first. Takes turns between six rankings, as
 * their values do not compare: the best estimated Trend scores and accelerations, first from the last day then from the
 * last week, then what the previous sweeps brought that was trending or **Emerging** when last measured. The last day
 * finds what is rising now, the last week what rose a few days ago and has slowed down since. A repository that several
 * rankings have takes one place. The estimates only serve to choose.
 */
export function selectMovers({ swept, snapshots, previous, excludedIds, now }: MoversInput): PoolEntry[] {
  const previousById = new Map(previous.map((entry) => [entry.id, entry]));
  const fromLastDay = estimateGains(swept, sinceLastDay(snapshots, now), now);
  const fromLastWeek = estimateGains(swept, sinceLastWeek(snapshots, now), now);
  const found = new Map(
    swept.map(({ id, nodeId }): [number, PoolEntry] => [
      id,
      { bestScore: 0, ...previousById.get(id), id, nodeId, lastDiscoveredAt: now.toISOString(), fromSweep: true },
    ])
  );
  const retained = previous
    .filter((entry) => entry.fromSweep && isRetained(entry, now))
    .map((entry) => found.get(entry.id) ?? entry);

  const rankBy = (estimates: readonly Estimate[], value: (estimate: Estimate) => number) =>
    estimates
      .map((estimate) => ({ id: estimate.id, value: value(estimate) }))
      .filter((ranked) => ranked.value > 0)
      .sort((a, b) => b.value - a.value || a.id - b.id)
      .map(({ id }) => found.get(id)!);
  const byScore = retained.toSorted((a, b) => b.bestScore - a.bestScore || a.id - b.id);
  const rankings = [
    rankBy(fromLastDay, ({ score }) => score),
    rankBy(fromLastDay, ({ acceleration }) => acceleration),
    rankBy(fromLastWeek, ({ score }) => score),
    rankBy(fromLastWeek, ({ acceleration }) => acceleration),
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

/** `acceleration` is 0 for a repository that cannot be **Emerging**, or when nothing tells what is usual for it. */
type Estimate = { id: number; score: number; acceleration: number };

/** Stars that a repository had, or fewer, this long ago. */
type Baseline = { stars: number; elapsedDays: number };
type FindBaseline = (repository: SweptRepository, ageDays: number) => Baseline | undefined;

const indexSnapshot = (snapshot: StarSnapshot, now: Date) => ({
  stars: new Map(snapshot.stars),
  hasGaps: snapshot.hasGaps ?? false,
  elapsedDays: Math.max(daysBetween(snapshot.takenAt, now), MIN_ELAPSED_DAYS),
});

/** Compares with the latest snapshot, but not with one of the same half-day when there is an earlier one. */
function sinceLastDay(snapshots: readonly StarSnapshot[], now: Date): FindBaseline {
  const snapshot =
    snapshots.findLast(({ takenAt }) => daysBetween(takenAt, now) >= MIN_ELAPSED_DAYS) ?? snapshots.at(-1);
  if (!snapshot) return () => undefined;
  const { stars, elapsedDays } = indexSnapshot(snapshot, now);
  return ({ id }) => {
    const before = stars.get(id);
    return before === undefined ? undefined : { stars: before, elapsedDays };
  };
}

/**
 * Compares with the oldest snapshot of the week that tells something about the repository. Its absence does too: a small
 * repository that suddenly rises is often in no snapshot before that. Not when the sweep had gaps, though.
 */
function sinceLastWeek(snapshots: readonly StarSnapshot[], now: Date): FindBaseline {
  const ofTheWeek = snapshots.filter((snapshot) => isWithinWeek(snapshot, now));
  // After a longer gap, the latest one is still better than none.
  const known = (ofTheWeek.length > 0 ? ofTheWeek : snapshots.slice(-1)).map((snapshot) =>
    indexSnapshot(snapshot, now)
  );
  return ({ id }, ageDays) => {
    for (const { stars, hasGaps, elapsedDays } of known) {
      const isNewer = ageDays <= elapsedDays && !stars.has(id);
      if (isNewer) return undefined;
      const before = stars.get(id) ?? (hasGaps ? undefined : maxStarsOfAbsent(ageDays - elapsedDays));
      if (before !== undefined) return { stars: before, elapsedDays };
    }
    return undefined;
  };
}

/**
 * Most stars of a repository that a complete sweep left out at this age. `undefined` when it leaves out those without a
 * recent push whatever their stars: nothing then tells how many it had.
 */
function maxStarsOfAbsent(ageDays: number): number | undefined {
  const tiers = SWEEP_TIERS.filter(({ minAgeDays, maxAgeDays }) => ageDays >= minAgeDays && ageDays <= maxAgeDays);
  const isWhateverThePush = tiers.some(({ lastPush }) => lastPush !== 'recent');
  return isWhateverThePush ? Math.max(...tiers.map(({ minStars }) => minStars)) : undefined;
}

/**
 * Estimates the last week from the stars gained since the baseline, relative to the time elapsed, or since the creation
 * for a repository without one. Leaves out those that rise too slowly.
 */
function estimateGains(swept: readonly SweptRepository[], findBaseline: FindBaseline, now: Date): Estimate[] {
  const estimates: Estimate[] = [];
  for (const repository of swept) {
    const { id, stars, createdAt } = repository;
    const ageDays = Math.max(daysBetween(createdAt, now), 1);
    const baseline = findBaseline(repository, ageDays);
    const { stars: before, elapsedDays } = baseline ?? { stars: 0, elapsedDays: ageDays };
    const dailyGain = (stars - before) / elapsedDays;
    const weeklyGain = Math.min(dailyGain * Math.min(WEEK_DAYS, ageDays), stars);
    if (weeklyGain < MIN_WEEKLY_GAIN) continue;

    const starsAtStart = stars - weeklyGain;
    const canBeEmerging =
      ageDays >= EMERGING_THRESHOLDS.minAgeDays &&
      starsAtStart < EMERGING_THRESHOLDS.maxStarsAtStart &&
      // The average of a long life is not an acceleration, and an old one can enter the sweep with any stars.
      (baseline !== undefined || maxStarsOfAbsent(ageDays) !== undefined);
    // Without a baseline nothing tells what is usual: this is then the highest acceleration it can have.
    const usualWeek = (before / Math.max(ageDays - elapsedDays, 1)) * WEEK_DAYS;
    estimates.push({
      id,
      score: computeTrendScore(weeklyGain, starsAtStart),
      acceleration: canBeEmerging ? weeklyGain / Math.max(usualWeek, EMERGING_THRESHOLDS.minUsual) : 0,
    });
  }
  return estimates;
}
