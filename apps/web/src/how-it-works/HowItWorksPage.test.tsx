import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import type * as Core from '@grasdouble/trends_core';

import { HowItWorksPage } from './HowItWorksPage.tsx';

// Not the real values: a figure written in the page would show.
vi.mock('@grasdouble/trends_core', async (importOriginal) => ({
  ...(await importOriginal<typeof Core>()),
  POOL_LIMIT: 1_001,
  SWEEP_LIMIT: 1_003,
  SWEEP_RECENT_PUSH_DAYS: 141,
  SWEEP_TIERS: [
    { minAgeDays: 0, maxAgeDays: 142, minStars: 1_031 },
    { minAgeDays: 143, maxAgeDays: 144, minStars: 1_032, lastPush: 'recent' },
    { minAgeDays: 143, maxAgeDays: 144, minStars: 1_033, lastPush: 'older' },
  ],
  PUBLISHED_LIMITS: { trending: 1_004, emerging: 1_005 },
  DAY_CLOSED_AFTER_HOURS: 3,
  MIN_SCORED_STARS: 1_002,
  WINDOW_DAYS: { '24h': 101, '7d': 102, '14d': 103, '30d': 104 },
  GAIN_FLOORS: { '24h': 1_011, '7d': 1_012, '14d': 1_013, '30d': 1_014 },
  USUAL_WEEKS: 111,
  EMERGING_THRESHOLDS: { maxStarsAtStart: 1_021, minAgeDays: 122, minUsual: 123, minAcceleration: 124 },
  FLAG_THRESHOLDS: {
    forksPer1000Stars: 131,
    contributionsPer1000Stars: 132,
    watchersPer1000Stars: 133,
    ownerAgeDays: 134,
  },
  SUSPECT_OTHER_SIGNALS: 135,
  computeTrendScore: () => 987.6,
}));

it('takes every threshold and the worked example from the core package', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  HTMLDialogElement.prototype.showModal = vi.fn();
  HTMLDialogElement.prototype.close = vi.fn();
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() => root.render(<HowItWorksPage section={null} toast={null} />));
  const text = (section: string) => document.querySelector(`[data-section="${section}"]`)!.textContent;
  const rowsOf = (section: string) =>
    [...document.querySelectorAll(`[data-section="${section}"] tbody tr`)].map((row) =>
      [...row.children].map((cell) => cell.textContent)
    );

  for (const expected of [
    'Up to 1,001 repositories',
    'Up to 1,003 more',
    'best 1,004 trending',
    'the 1,005 Emerging',
  ]) {
    expect(text('collection')).toContain(expected);
  }
  expect(rowsOf('collection')).toEqual([
    ['Up to 142 days ago', 'Any', '1,031'],
    ['143 to 144 days ago', 'Within 141 days', '1,032'],
    ['143 to 144 days ago', 'More than 141 days', '1,033'],
  ]);
  expect(text('collection')).toContain('from 03:00 UTC');
  expect(text('trend-score')).toContain('fewer than 1,002 stars');
  expect(text('trend-score')).toContain('÷ √1,002 = 987.6');
  expect(rowsOf('trend-score')).toEqual([
    ['24h', '101', '1,011 stars'],
    ['7 days', '102', '1,012 stars'],
    ['14 days', '103', '1,013 stars'],
    ['1 month', '104', '1,014 stars'],
  ]);
  for (const expected of [
    'in the last 102 complete days',
    'up to 111 weeks',
    'at least 123 stars',
    'fewer than 1,021 stars 102 days ago',
    'at least 122 days ago',
    'at least ×124.0',
  ]) {
    expect(text('emerging')).toContain(expected);
  }
  for (const expected of [
    'fewer than 131 per 1,000 stars',
    'fewer than 132 per 1,000 stars',
    'fewer than 133 per 1,000 stars',
    'less than 134 days',
    'at least 135 other signals',
  ]) {
    expect(text('unusual-activity')).toContain(expected);
  }
  act(() => root.unmount());
  vi.unstubAllGlobals();
});
