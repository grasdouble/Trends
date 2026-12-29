import { expect, it } from 'vitest';

import { formatAge } from './format.ts';

it.each([
  ['2026-12-28', 'today'],
  ['2026-12-27', 'today'],
  ['2026-12-26', '1 day ago'],
  ['2026-10-28', '60 days ago'],
  ['2026-10-27', '2 months ago'],
  ['2025-12-27', '12 months ago'],
  ['2024-12-27', '2 years ago'],
])('gives the age of %s in calendar days, months or years', (day, expected) => {
  expect(formatAge(day, '2026-12-27T00:10:00.000Z')).toBe(expected);
});
