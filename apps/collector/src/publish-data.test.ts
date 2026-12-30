import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { EmergingRepository, Flag, TrendingRepository, TrendsData } from '@grasdouble/trends_core';

import { publishData } from './publish-data.ts';

const SUSPECT: Flag = { level: 'suspect', reasons: ['few-forks', 'few-contributions', 'few-watchers'] };
const CAUTION: Flag = { level: 'caution', reasons: ['few-forks', 'new-owner'] };

let root: string;
let origin: string;
let clone: string;
let out: string;

const git = (cwd: string, ...args: string[]) =>
  execFileSync(
    'git',
    ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args],
    { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
  ).trim();

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'trends-publish-'));
  origin = join(root, 'origin');
  clone = join(root, 'clone');
  out = join(root, 'out');
  git(root, 'init', '--initial-branch=main', origin);
  git(origin, 'commit', '--allow-empty', '--message=first');
  git(origin, 'commit', '--allow-empty', '--message=second');
  // As actions/checkout does. A file URL, because git ignores the depth of a plain path.
  git(root, 'clone', '--depth=1', '--single-branch', pathToFileURL(origin).href, clone);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(root, { recursive: true, force: true });
});

const repository = (id: number, flag?: Flag): TrendingRepository => ({
  id,
  fullName: `owner/repository-${id}`,
  url: `https://github.com/owner/repository-${id}`,
  description: null,
  language: null,
  topics: [],
  stars: 1_000,
  trends: { '7d': { gain: 100, score: 3 } },
  ...(flag && { flag }),
});

/** One commit per run on the `data` branch, as the Collect workflow does. */
async function collect(...runs: [generatedAt: string, ...repositories: TrendingRepository[]][]) {
  const isNew = git(origin, 'branch', '--list', 'data') === '';
  git(origin, 'switch', ...(isNew ? ['--orphan', 'data'] : ['data']));
  for (const [generatedAt, ...repositories] of runs) {
    await writeFile(join(origin, 'trends.json'), JSON.stringify({ generatedAt, repositories }));
    git(origin, 'add', 'trends.json');
    git(origin, 'commit', `--message=${generatedAt}`);
  }
  git(origin, 'switch', 'main');
}

/** Commits a `trends.json` with this content, or its removal. */
async function commitFile(content: string | null) {
  git(origin, 'switch', 'data');
  if (content === null) await rm(join(origin, 'trends.json'));
  else await writeFile(join(origin, 'trends.json'), content);
  git(origin, 'add', '--all');
  git(origin, 'commit', '--message=broken');
  git(origin, 'switch', 'main');
}

const publish = (days = 90) => publishData({ out, days, cwd: clone });
const read = async (file: string) => JSON.parse(await readFile(join(out, file), 'utf8')) as TrendsData;
const flagsOf = async (day: string) =>
  Object.fromEntries((await read(`days/${day}.json`)).repositories.map(({ id, flag }) => [id, flag?.level]));

it('publishes nothing without a data branch, and fails when the remote cannot be read', async () => {
  expect(await publish()).toBeNull();
  expect(existsSync(out)).toBe(false);

  await rm(origin, { recursive: true });
  await expect(publish()).rejects.toThrow();
});

it('publishes a single run as the latest data and as a day', async () => {
  await collect(['2026-12-28T09:58:02.341Z', repository(1)]);
  expect(await publish()).toEqual(['2026-12-28']);
  expect(await read('trends.json')).toEqual(await read('days/2026-12-28.json'));
  expect(await read('days/index.json')).toEqual({ days: ['2026-12-28'] });
});

it('keeps the last run of each UTC day and leaves missing days out', async () => {
  await collect(
    ['2026-12-24T23:59:59.000Z', repository(1)],
    ['2026-12-27T00:00:00.000Z', repository(2)],
    ['2026-12-27T09:00:00.000Z', repository(3)],
    ['2026-12-28T09:00:00.000Z', repository(4)]
  );
  expect(await publish()).toEqual(['2026-12-28', '2026-12-27', '2026-12-24']);
  expect((await read('days/2026-12-27.json')).repositories.map(({ id }) => id)).toEqual([3]);
});

it('stops 90 calendar days back, and removes the days published before that', async () => {
  await collect(
    ['2026-09-28T09:00:00.000Z', repository(1)],
    ['2026-09-29T09:00:00.000Z', repository(1)],
    ['2026-09-30T09:00:00.000Z', repository(1)],
    ['2026-12-27T09:00:00.000Z', repository(1)]
  );
  expect(await publish()).toEqual(['2026-12-27', '2026-09-30', '2026-09-29']);

  await collect(['2026-12-28T09:00:00.000Z', repository(1)]);
  expect(await publish()).toEqual(['2026-12-28', '2026-12-27', '2026-09-30']);
  expect((await readdir(join(out, 'days'))).sort()).toEqual([
    '2026-09-30.json',
    '2026-12-27.json',
    '2026-12-28.json',
    'index.json',
  ]);
});

it('gets the whole history even when the branch was fetched with a depth of 1 before', async () => {
  await collect(['2026-12-27T09:00:00.000Z', repository(1)], ['2026-12-28T09:00:00.000Z', repository(1)]);
  git(clone, 'fetch', '--depth=1', 'origin', 'refs/heads/data');
  expect(git(clone, 'rev-list', '--count', 'FETCH_HEAD')).toBe('1');
  expect(await publish()).toEqual(['2026-12-28', '2026-12-27']);
});

it('writes pool.json only when asked to, from the same commit as trends.json', async () => {
  await collect(['2026-12-28T09:58:02.341Z', repository(1)]);
  git(origin, 'switch', 'data');
  await writeFile(join(origin, 'pool.json'), '[{"id":1}]');
  git(origin, 'add', 'pool.json');
  git(origin, 'commit', '--message=pool');
  git(origin, 'switch', 'main');

  await publish();
  expect(existsSync(join(out, 'pool.json'))).toBe(false);

  await publishData({ out, days: 90, cwd: clone, pool: true });
  expect(await readFile(join(out, 'pool.json'), 'utf8')).toBe('[{"id":1}]');
  expect(await read('trends.json')).toEqual(await read('days/2026-12-28.json'));
});

it('applies the most recently observed flag, or absence of flag, to older days', async () => {
  await collect(
    ['2026-12-26T09:00:00.000Z', repository(1), repository(2, SUSPECT), repository(3, SUSPECT), repository(4)],
    ['2026-12-27T09:00:00.000Z', repository(3, CAUTION), repository(4)],
    ['2026-12-28T08:00:00.000Z', repository(4, CAUTION)],
    ['2026-12-28T09:00:00.000Z', repository(1, SUSPECT), repository(2)]
  );
  await publish();
  // 3 and 4 left before the latest day; the replaced run of the 28th does not count.
  expect(await flagsOf('2026-12-26')).toEqual({ 1: 'suspect', 2: undefined, 3: 'caution', 4: undefined });
  expect(await flagsOf('2026-12-27')).toEqual({ 3: 'caution', 4: undefined });
  expect(await flagsOf('2026-12-28')).toEqual({ 1: 'suspect', 2: undefined });
});

it('keeps the daily stars and the details of every day, next to days collected without them', async () => {
  const details = {
    dailyStars: Array.from({ length: 30 }, (_, day) => day),
    createdOn: '2026-01-01',
    pushedOn: '2026-12-27',
    license: null,
    website: 'https://example.com',
    forks: 100,
    issues: null,
    pullRequests: 40,
    watchers: 30,
    latestRelease: { tag: 'v1.2.0', publishedOn: '2026-12-20' },
  };
  await collect(
    ['2026-12-26T09:00:00.000Z', repository(1)],
    ['2026-12-27T09:00:00.000Z', { ...repository(1, SUSPECT), ...details }],
    ['2026-12-28T09:00:00.000Z', { ...repository(1), ...details, license: 'MIT' }]
  );
  await publish();
  expect((await read('days/2026-12-26.json')).repositories).toEqual([repository(1)]);
  expect((await read('days/2026-12-27.json')).repositories).toEqual([{ ...repository(1), ...details }]);
  expect((await read('trends.json')).repositories).toEqual([{ ...repository(1), ...details, license: 'MIT' }]);
});

it('keeps the Emerging repositories, with the same latest flags as the others', async () => {
  const emerging = (id: number, flag?: Flag): EmergingRepository => {
    const { trends: _, ...rest } = repository(id, flag);
    return { ...rest, emerging: { gain: 40, usual: 12.5, acceleration: 3.2 } };
  };
  await collect(['2026-12-27T09:00:00.000Z', repository(1), repository(2, SUSPECT)]);
  await commitFile(
    JSON.stringify({
      generatedAt: '2026-12-28T09:00:00.000Z',
      repositories: [repository(2)],
      emerging: [emerging(1, SUSPECT), emerging(2)],
    })
  );
  await publish();
  expect(await flagsOf('2026-12-27')).toEqual({ 1: 'suspect', 2: undefined });
  expect((await read('trends.json')).emerging).toEqual([emerging(1, SUSPECT), emerging(2)]);
  expect((await read('days/2026-12-28.json')).emerging).toEqual([emerging(1, SUSPECT), emerging(2)]);
  expect(await read('days/2026-12-27.json')).not.toHaveProperty('emerging');
});

it.each([
  ['truncated', '{"generatedAt":"2026-12-27T'],
  ['without repositories', '{"generatedAt":"2026-12-27T09:00:00.000Z"}'],
  ['without date', '{"repositories":[]}'],
  ['deleted', null],
])('skips a past run that is %s with a warning, but fails when it is the latest', async (_, content) => {
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  await collect(['2026-12-26T09:00:00.000Z', repository(1)]);
  await commitFile(content);
  await expect(publish()).rejects.toThrow();
  expect(warning).not.toHaveBeenCalled();

  await collect(['2026-12-28T09:00:00.000Z', repository(1)]);
  expect(await publish()).toEqual(['2026-12-28', '2026-12-26']);
  expect(warning).toHaveBeenCalledOnce();
});
