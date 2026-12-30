import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { TrendsData } from '@grasdouble/trends_core';
import { POOL_LIMIT, SWEEP_LIMIT } from '@grasdouble/trends_core';

import type { Collected } from './collect.ts';
import type { StarSnapshot } from './movers.ts';
import type { PoolEntry } from './pool.ts';
import { collectCandidates, completeCollection } from './collect.ts';
import { GitHubClient } from './github-client.ts';
import { COLLECTION_BUDGET_MS, SETTINGS, SWEEP_BUDGET_MS } from './settings.ts';
import { fetchTrendingPage } from './trending-page.ts';

const { values } = parseArgs({
  options: { out: { type: 'string' }, step: { type: 'string' }, limit: { type: 'string' } },
});
const { out, step } = values;
const limit = values.limit === undefined ? POOL_LIMIT : Number(values.limit);
const token = process.env.GITHUB_TOKEN;

if (
  !out ||
  !Number.isInteger(limit) ||
  limit < 1 ||
  limit > POOL_LIMIT ||
  !(step === undefined || ((step === 'candidates' || step === 'sweep') && values.limit === undefined))
) {
  throw new Error(`Usage: main.ts --out <directory> [--step candidates|sweep | --limit <1-${POOL_LIMIT}>]`);
}
if (!token) throw new Error('GITHUB_TOKEN is required');

const trendsFile = join(out, 'trends.json');
const poolFile = join(out, 'pool.json');
const starsFile = join(out, 'stars.json');
await mkdir(out, { recursive: true });

// Two steps that only share files, so that the first result can be published in between.
if (step !== 'sweep') {
  const now = new Date();
  const collected = await collectCandidates({
    github: createClient(now),
    fetchTrendingPage: SETTINGS.useTrendingPage ? fetchTrendingPage : null,
    previousPool: (await readState<PoolEntry[]>(poolFile)) ?? [],
    limit,
    now,
  });
  await writeCollected(collected);
}

if (step !== 'candidates') {
  const trends = await readState<TrendsData>(trendsFile);
  const pool = await readState<PoolEntry[]>(poolFile);
  if (!trends?.isPartial || !pool) throw new Error('No partial collection to complete');
  const { snapshot, ...collected } = await completeCollection({
    github: createClient(new Date(trends.generatedAt)),
    partial: { trends, pool },
    // A chosen limit asks for a small and quick run.
    sweep:
      values.limit === undefined
        ? {
            snapshot: await readState<StarSnapshot>(starsFile),
            limit: SWEEP_LIMIT,
            budget: SWEEP_BUDGET_MS,
            startedAt: new Date(),
          }
        : null,
  });
  await writeCollected(collected);
  if (snapshot) await writeFile(starsFile, JSON.stringify(snapshot));
}

/** Both steps share the same time budget. */
function createClient(collectionStart: Date): GitHubClient {
  return new GitHubClient({ token: token!, deadline: collectionStart.getTime() + COLLECTION_BUDGET_MS });
}

async function writeCollected({ trends, pool, counts }: Collected): Promise<void> {
  await writeFile(trendsFile, JSON.stringify(trends));
  await writeFile(poolFile, JSON.stringify(pool));
  process.stdout.write(`Collected ${JSON.stringify(counts)}\n`);
}

/** `null` when no previous run wrote this file. */
async function readState<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}
