import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { Sweep } from './sweep.ts';

const DAY_MS = 86_400_000;
/** Over a shorter time, a handful of stars would pass for a fast rise. Also the least time between two snapshots. */
export const MIN_ELAPSED_DAYS = 0.5;
/** A week, plus half a day: the collection does not start at the same time every day. */
const MAX_AGE_DAYS = 7.5;

/** Stars of the repositories of a complete sweep. */
export type StarSnapshot = {
  /** ISO 8601 date-time. */
  takenAt: string;
  /** By ascending id. */
  stars: [id: number, stars: number][];
  /** Present when the sweep could not read everything: the absence of a repository then tells nothing. */
  hasGaps?: true;
};

export const daysBetween = (start: string, end: Date) => (end.getTime() - Date.parse(start)) / DAY_MS;

/** Whether the snapshot is recent enough to tell what was gained in a week. */
export const isWithinWeek = ({ takenAt }: StarSnapshot, now: Date) => daysBetween(takenAt, now) <= MAX_AGE_DAYS;

/**
 * Whether to keep the stars of a complete sweep, given the previous snapshots, oldest first. Not right after another one:
 * the reruns of a day would add as many snapshots that tell nothing more.
 */
export function shouldAddSnapshot(previous: readonly StarSnapshot[], now: Date): boolean {
  const latest = previous.at(-1);
  return !latest || daysBetween(latest.takenAt, now) >= MIN_ELAPSED_DAYS;
}

export function takeSnapshot(
  { repositories, hasGaps }: Pick<Sweep, 'repositories' | 'hasGaps'>,
  now: Date
): StarSnapshot {
  return {
    takenAt: now.toISOString(),
    ...(hasGaps && { hasGaps }),
    stars: repositories.map(({ id, stars }): [number, number] => [id, stars]).sort(([a], [b]) => a - b),
  };
}

const SNAPSHOTS_DIRECTORY = 'stars';
/** Sorts by date. Without colons, which some file systems refuse. */
const pathOf = (stateDirectory: string, { takenAt }: Pick<StarSnapshot, 'takenAt'>) =>
  join(stateDirectory, SNAPSHOTS_DIRECTORY, `${takenAt.replaceAll(':', '-')}.json`);

/** Reads the snapshots, oldest first. Each one has its own file, never written again: git stores it once. */
export async function readSnapshots(stateDirectory: string): Promise<StarSnapshot[]> {
  const directory = join(stateDirectory, SNAPSHOTS_DIRECTORY);
  await mkdir(directory, { recursive: true });
  await moveSingleSnapshot(stateDirectory);
  const files = (await readdir(directory)).filter((file) => file.endsWith('.json')).sort();
  return Promise.all(files.map((file) => readSnapshot(join(directory, file))));
}

/** Until January 2027, `stars.json` was the only snapshot. To remove once the `data` branch no longer has that file. */
async function moveSingleSnapshot(stateDirectory: string): Promise<void> {
  const file = join(stateDirectory, 'stars.json');
  try {
    await rename(file, pathOf(stateDirectory, await readSnapshot(file)));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

const readSnapshot = async (file: string) => JSON.parse(await readFile(file, 'utf8')) as StarSnapshot;

/**
 * Writes a new snapshot, then deletes the previous ones that are too old to serve again. Only then: as long as no sweep
 * completes, the old ones are all there is to compare with.
 */
export async function addSnapshot(
  stateDirectory: string,
  previous: readonly StarSnapshot[],
  added: StarSnapshot
): Promise<void> {
  await writeFile(pathOf(stateDirectory, added), JSON.stringify(added));
  const now = new Date(added.takenAt);
  for (const snapshot of previous) {
    if (!isWithinWeek(snapshot, now)) await rm(pathOf(stateDirectory, snapshot));
  }
}
