import { lastCompleteDay } from '@grasdouble/trends_core';

const DAY_MS = 86_400_000;

/**
 * Day of each value of a star curve, as `YYYY-MM-DD`, up to the last complete one before the collection.
 * @param collectedAt ISO 8601 date-time
 */
export function listCurveDays(length: number, collectedAt: string): string[] {
  const lastDay = Date.parse(lastCompleteDay(new Date(collectedAt)));
  return Array.from({ length }, (_, index) =>
    new Date(lastDay - (length - 1 - index) * DAY_MS).toISOString().slice(0, 10)
  );
}
