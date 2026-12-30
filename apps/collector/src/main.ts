import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { POOL_LIMIT } from '@grasdouble/trends_core';

import type { PoolEntry } from './pool.ts';
import { collect } from './collect.ts';
import { GitHubClient } from './github-client.ts';
import { SETTINGS } from './settings.ts';
import { fetchTrendingPage } from './trending-page.ts';

const { values } = parseArgs({ options: { out: { type: 'string' }, limit: { type: 'string' } } });
const limit = values.limit === undefined ? POOL_LIMIT : Number(values.limit);
const token = process.env.GITHUB_TOKEN;

if (!values.out || !Number.isInteger(limit) || limit < 1 || limit > POOL_LIMIT) {
  throw new Error(`Usage: main.ts --out <directory> [--limit <1-${POOL_LIMIT}>]`);
}
if (!token) throw new Error('GITHUB_TOKEN is required');

const poolFile = join(values.out, 'pool.json');
const { trends, pool, counts } = await collect({
  github: new GitHubClient({ token }),
  fetchTrendingPage: SETTINGS.useTrendingPage ? fetchTrendingPage : null,
  previousPool: await readPool(poolFile),
  limit,
  now: new Date(),
});

await mkdir(values.out, { recursive: true });
await writeFile(join(values.out, 'trends.json'), JSON.stringify(trends));
await writeFile(poolFile, JSON.stringify(pool));
process.stdout.write(`Collected ${JSON.stringify(counts)}\n`);

/** The first run has no previous pool. */
async function readPool(file: string): Promise<PoolEntry[]> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as PoolEntry[];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}
