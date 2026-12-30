import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const boundary = Math.floor((Date.now() - 9 * HOUR_MS) / DAY_MS) * DAY_MS + 9 * HOUR_MS;

/** As the guard step of the Collect workflow does. */
const isCollected = (input: string) =>
  spawnSync('jq', ['-e', '-f', join(import.meta.dirname, 'is-collected.jq')], { input }).status === 0;
const trends = (time: number, isPartial?: true) =>
  JSON.stringify({ generatedAt: new Date(time).toISOString(), isPartial });

it('only takes a complete collection since the last 09:00 UTC for the one of the day', () => {
  expect(isCollected(trends(boundary))).toBe(true);
  expect(isCollected(trends(boundary - 1000))).toBe(false);
  expect(isCollected(trends(boundary, true))).toBe(false);
  expect(isCollected('{"generatedAt":"20')).toBe(false);
});
