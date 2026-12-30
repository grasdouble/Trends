import { execFileSync } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { DayIndex, TrendsData } from '@grasdouble/trends_core';

import { errorMessage, warn } from './log.ts';

const DATA_REF = 'refs/heads/data';
/** Status of `git ls-remote --exit-code` when the remote answered but has no such branch. */
const NO_MATCHING_REF = 2;
/** What git itself uses for `--unshallow`, which it refuses in a repository that is already complete. */
const WHOLE_HISTORY = '--depth=2147483647';
const DAY_MS = 86_400_000;

export type PublishOptions = {
  /** Directory of the web app data. */
  out: string;
  /** How many calendar days to publish, up to the latest one collected. */
  days: number;
  /** Directory inside the repository. */
  cwd: string;
  /** Whether to also write the `pool.json` of the `data` branch, which is for local collection only. */
  pool?: boolean;
};

/**
 * Writes the latest `trends.json` of the `data` branch, one `days/<day>.json` per UTC day and `days/index.json`,
 * and with `pool` the `pool.json` of the latest run.
 * @returns the published days, most recent first, or `null` when there is no `data` branch yet
 */
export async function publishData({ out, days, cwd, pool = false }: PublishOptions): Promise<string[] | null> {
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

  const rankings = selectDays(readRuns(commits, readTrends), days);
  applyLatestFlags(rankings);

  const daysDirectory = join(out, 'days');
  await rm(daysDirectory, { recursive: true, force: true });
  await mkdir(daysDirectory, { recursive: true });
  await writeFile(join(out, 'trends.json'), readTrends(tip));
  if (pool) await writeFile(join(out, 'pool.json'), git('show', `${tip}:pool.json`));
  for (const ranking of rankings) {
    await writeFile(join(daysDirectory, `${dayOf(ranking)}.json`), JSON.stringify(ranking));
  }
  const index: DayIndex = { days: rankings.map(dayOf) };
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

/** The last run of each day, most recent day first. Lets go of older runs while reading: the history is unbounded. */
function selectDays(runs: Iterable<TrendsData>, days: number): TrendsData[] {
  const byDay = new Map<string, TrendsData>();
  let latest = '';
  for (const run of runs) {
    const day = dayOf(run);
    if (day > latest) latest = day;
    if (Date.parse(latest) - Date.parse(day) >= days * DAY_MS) continue;
    const other = byDay.get(day);
    if (!other || run.generatedAt > other.generatedAt) byDay.set(day, run);
  }
  return [...byDay.values()]
    .filter((run) => Date.parse(latest) - Date.parse(dayOf(run)) < days * DAY_MS)
    .sort((a, b) => b.generatedAt.localeCompare(a.generatedAt));
}

/** Gives each repository, on every day, the flag or absence of flag of the most recent day it appears in. */
function applyLatestFlags(rankings: readonly TrendsData[]) {
  const latestFlags = new Map<number, TrendsData['repositories'][number]['flag']>();
  for (const { repositories, emerging = [] } of rankings) {
    for (const repository of [...repositories, ...emerging]) {
      if (!latestFlags.has(repository.id)) latestFlags.set(repository.id, repository.flag);
      const flag = latestFlags.get(repository.id);
      if (flag) repository.flag = flag;
      else delete repository.flag;
    }
  }
}
