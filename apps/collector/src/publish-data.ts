import { execFileSync } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import type { DayIndex, TrendsData } from '@grasdouble/trends_core';
import { lastCompleteDay } from '@grasdouble/trends_core';

import { errorMessage, warn } from './log.ts';

const DATA_REF = 'refs/heads/data';
/** Status of `git ls-remote --exit-code` when the remote answered but has no such branch. */
const NO_MATCHING_REF = 2;
/** What git itself uses for `--unshallow`, which it refuses in a repository that is already complete. */
const WHOLE_HISTORY = '--depth=2147483647';
const DAY_MS = 86_400_000;
/** What a run needs of the previous ones: files or directories. `stars.json` is the former single snapshot. */
const STATE_PATHS = ['pool.json', 'stars', 'stars.json'];

export type PublishOptions = {
  /** Directory of the web app data. */
  out: string;
  /** How many calendar days to publish, up to the latest one collected. */
  days: number;
  /** Directory inside the repository. */
  cwd: string;
  /** Whether to also write the state of the `data` branch, star snapshots included, which is for local collection only. */
  state?: boolean;
};

/**
 * Writes the latest `trends.json` of the `data` branch, partial or not, one `days/<day>.json` per UTC day with a complete
 * collection and `days/index.json`, and with `state` the `STATE_PATHS` of the latest run.
 * @returns the published days, most recent first, or `null` when there is no `data` branch yet
 */
export async function publishData({ out, days, cwd, state = false }: PublishOptions): Promise<string[] | null> {
  const git = (...args: string[]) =>
    execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      maxBuffer: Infinity,
      stdio: ['ignore', 'pipe', 'inherit'],
    }).trimEnd();

  if (!hasDataBranch(git)) return null;
  git('fetch', '--no-tags', WHOLE_HISTORY, 'origin', DATA_REF);
  const tip = git('rev-parse', 'FETCH_HEAD');
  const commits = git('rev-list', tip, '--', 'trends.json').split('\n');
  const readTrends = (commit: string) => git('show', `${commit}:trends.json`);

  const runs = selectRuns(readRuns(commits, readTrends), days);
  // Partial runs too: what they observed is as recent as the rest.
  applyLatestFlags(runs);
  // A day that stayed partial is left out: the ranks of the next one would be compared with a list that is too short.
  const rankings = runs.filter(({ isPartial }) => !isPartial);

  const daysDirectory = join(out, 'days');
  await rm(daysDirectory, { recursive: true, force: true });
  await mkdir(daysDirectory, { recursive: true });
  await writeFile(join(out, 'trends.json'), JSON.stringify(selectLatest(runs)));
  if (state) {
    for (const path of STATE_PATHS) await rm(join(out, path), { recursive: true, force: true });
    const files = git('ls-tree', '-r', '--full-tree', '--name-only', tip, '--', ...STATE_PATHS).split('\n');
    for (const file of files.filter(Boolean)) {
      await mkdir(dirname(join(out, file)), { recursive: true });
      await writeFile(join(out, file), git('show', `${tip}:${file}`));
    }
  }
  for (const ranking of rankings) {
    await writeFile(join(daysDirectory, `${dayOf(ranking)}.json`), JSON.stringify(ranking));
  }
  const index: DayIndex = {
    days: rankings.map(dayOf),
    emergingDays: rankings.filter(({ emerging }) => emerging !== undefined).map(dayOf),
  };
  await writeFile(join(daysDirectory, 'index.json'), JSON.stringify(index));
  return index.days;
}

function hasDataBranch(git: (...args: string[]) => string): boolean {
  try {
    git('ls-remote', '--exit-code', '--heads', 'origin', DATA_REF);
    return true;
  } catch (error) {
    if ((error as { status?: unknown }).status === NO_MATCHING_REF) return false;
    throw error;
  }
}

/** An unreadable past run is skipped: it would otherwise block every deployment. The latest one has to be valid. */
function* readRuns(commits: readonly string[], readTrends: (commit: string) => string): Generator<TrendsData> {
  for (const [index, commit] of commits.entries()) {
    let run: TrendsData;
    try {
      run = parseTrends(readTrends(commit));
    } catch (error) {
      if (index === 0) throw error;
      warn(`Skipped the unreadable trends.json of commit ${commit}: ${errorMessage(error)}`);
      continue;
    }
    yield run;
  }
}

function parseTrends(json: string): TrendsData {
  const data = JSON.parse(json) as Partial<TrendsData> | null;
  if (Number.isNaN(Date.parse(data?.generatedAt ?? '')) || !Array.isArray(data?.repositories)) {
    throw new Error('generatedAt or repositories is missing or invalid');
  }
  return data as TrendsData;
}

const dayOf = ({ generatedAt }: TrendsData) => generatedAt.slice(0, 10);

/**
 * The runs worth reading, most recent first: the last complete one of each day, and the last partial one when no complete
 * one came after it. Lets go of the others while reading: the history is unbounded.
 */
function selectRuns(runs: Iterable<TrendsData>, days: number): TrendsData[] {
  const byDay = new Map<string, { complete?: TrendsData; partial?: TrendsData }>();
  let latest = '';
  const isRecent = (day: string) => Date.parse(latest) - Date.parse(day) < days * DAY_MS;
  for (const run of runs) {
    const day = dayOf(run);
    if (day > latest) latest = day;
    if (!isRecent(day)) continue;
    const ofDay = byDay.get(day) ?? {};
    const kind = run.isPartial ? 'partial' : 'complete';
    const other = ofDay[kind];
    if (!other || run.generatedAt > other.generatedAt) byDay.set(day, { ...ofDay, [kind]: run });
  }
  return [...byDay]
    .filter(([day]) => isRecent(day))
    .flatMap(([, { complete, partial }]) => {
      const isCompleted = complete && partial && complete.generatedAt >= partial.generatedAt;
      return [complete, isCompleted ? undefined : partial].filter((run) => run !== undefined);
    })
    .sort((a, b) => b.generatedAt.localeCompare(a.generatedAt));
}

/** The most recent run, or the last complete one when it covers the same days: a partial one would only take away. */
function selectLatest(runs: readonly TrendsData[]): TrendsData {
  const latest = runs[0]!;
  const coveredDay = ({ generatedAt }: TrendsData) => lastCompleteDay(new Date(generatedAt));
  return runs.find((run) => !run.isPartial && coveredDay(run) === coveredDay(latest)) ?? latest;
}

/** Gives each repository, in every run, the flag or absence of flag of the most recent one it appears in. */
function applyLatestFlags(runs: readonly TrendsData[]) {
  const latestFlags = new Map<number, TrendsData['repositories'][number]['flag']>();
  for (const { repositories, emerging = [] } of runs) {
    for (const repository of [...repositories, ...emerging]) {
      if (!latestFlags.has(repository.id)) latestFlags.set(repository.id, repository.flag);
      const flag = latestFlags.get(repository.id);
      if (flag) repository.flag = flag;
      else delete repository.flag;
    }
  }
}
