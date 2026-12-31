import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { StarSnapshot } from './snapshots.ts';
import { addSnapshot, readSnapshots, shouldAddSnapshot, takeSnapshot } from './snapshots.ts';

const now = new Date('2026-12-28T10:00:00.000Z');
const snapshot = (daysAgo: number, ...stars: [number, number][]): StarSnapshot => ({
  takenAt: new Date(now.getTime() - daysAgo * 86_400_000).toISOString(),
  stars,
});

describe('shouldAddSnapshot', () => {
  it('adds the first snapshot', () => {
    expect(shouldAddSnapshot([], now)).toBe(true);
  });

  it('does not add one less than 12 hours after the latest', () => {
    expect(shouldAddSnapshot([snapshot(3), snapshot(0.499)], now)).toBe(false);
    expect(shouldAddSnapshot([snapshot(3), snapshot(0.5)], now)).toBe(true);
  });
});

it('takes a compact snapshot in a stable order', () => {
  const swept = [2, 1].map((id) => ({ id, nodeId: `R_${id}`, stars: 60 + id, createdAt: now.toISOString() }));
  expect(takeSnapshot({ repositories: swept, hasGaps: false }, now)).toStrictEqual({
    takenAt: '2026-12-28T10:00:00.000Z',
    stars: [
      [1, 61],
      [2, 62],
    ],
  });
  expect(takeSnapshot({ repositories: swept, hasGaps: true }, now)).toMatchObject({ hasGaps: true });
});

describe('the snapshot files', () => {
  let directory: string;
  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'trends-snapshots-'));
  });
  afterEach(() => rm(directory, { recursive: true, force: true }));

  const add = async (added: StarSnapshot) => addSnapshot(directory, await readSnapshots(directory), added);
  const files = () => readdir(join(directory, 'stars'));

  it('are read from the oldest to the latest, and there can be none', async () => {
    expect(await readSnapshots(directory)).toEqual([]);
    await add(snapshot(1, [1, 60]));
    await add(snapshot(0, [1, 70]));
    expect(await files()).toEqual(['2026-12-27T10-00-00.000Z.json', '2026-12-28T10-00-00.000Z.json']);
    expect(await readSnapshots(directory)).toEqual([snapshot(1, [1, 60]), snapshot(0, [1, 70])]);
  });

  it('are deleted after a week, once a new one is added', async () => {
    const dates = [8.5, 7.6, 7.4, 6, 1];
    for (const daysAgo of dates) await add(snapshot(daysAgo));
    expect(await files()).toHaveLength(dates.length);
    await add(snapshot(0));
    expect(await readSnapshots(directory)).toEqual([7.4, 6, 1, 0].map((daysAgo) => snapshot(daysAgo)));
  });

  it('stay whatever their age as long as no new one is added', async () => {
    await add(snapshot(40));
    await add(snapshot(39));
    expect(await readSnapshots(directory)).toEqual([snapshot(40), snapshot(39)]);
  });

  it('take over the former single snapshot, as it is', async () => {
    const former = JSON.stringify(snapshot(1, [1, 60]));
    await writeFile(join(directory, 'stars.json'), former);
    expect(await readSnapshots(directory)).toEqual([snapshot(1, [1, 60])]);
    expect(await readdir(directory)).toEqual(['stars']);
    expect(await readFile(join(directory, 'stars', '2026-12-27T10-00-00.000Z.json'), 'utf8')).toBe(former);
    await add(snapshot(0));
    expect(await readSnapshots(directory)).toHaveLength(2);
  });
});
