import { describe, expect, it } from 'vitest';

import type { StarWeek } from './scoring.ts';
import { computeTrends, lastCompleteDay, listDailyStars, measureTrend } from './scoring.ts';
import { HISTORY_WEEKS, TREND_WINDOWS, USUAL_WEEKS, WINDOW_DAYS } from './window.ts';

const week = (sunday: string, days: number[]): StarWeek => ({
  week: Date.parse(`${sunday}T00:00:00Z`) / 1000,
  total: days.reduce((sum, stars) => sum + stars, 0),
  days,
});

// Newest first, as GitHub returns them. 2026-12-27 is a Sunday.
const history = [
  week('2026-12-27', [1, 2, 4, 0, 0, 0, 0]),
  week('2026-12-20', [10, 20, 30, 40, 50, 60, 70]),
  week('2026-12-13', [100, 200, 300, 400, 500, 600, 700]),
];

describe('measureTrend', () => {
  it('counts complete days across week boundaries and excludes the current partial day', () => {
    const tuesday = new Date('2026-12-29T15:30:00Z');
    expect(measureTrend(10_000, history, '24h', tuesday).gain).toBe(2);
    // Tuesday 22 to Monday 28.
    expect(measureTrend(10_000, history, '7d', tuesday).gain).toBe(30 + 40 + 50 + 60 + 70 + 1 + 2);
    // Tuesday 15 to Monday 28.
    expect(measureTrend(10_000, history, '14d', tuesday).gain).toBe(300 + 400 + 500 + 600 + 700 + 280 + 3);
  });

  it('looks at the previous week when the current day is a Sunday', () => {
    const sunday = new Date('2026-12-27T12:00:00Z');
    expect(measureTrend(10_000, history, '24h', sunday).gain).toBe(70);
    expect(measureTrend(10_000, history, '7d', sunday).gain).toBe(280);
  });

  it('counts a day from 09:00 UTC on the next day, once GitHub has closed it', () => {
    expect(measureTrend(10_000, history, '24h', new Date('2026-12-28T08:59:59.999Z')).gain).toBe(70);
    expect(measureTrend(10_000, history, '24h', new Date('2026-12-28T09:00:00Z')).gain).toBe(1);
  });

  it('leaves out the day still open after midnight UTC, but not from the stars since the window end', () => {
    // Sunday is still open and already has 30 stars.
    const open = [week('2026-12-27', [30, 0, 0, 0, 0, 0, 0]), week('2026-12-20', [0, 0, 0, 0, 0, 5, 70])];
    const expected = { gain: 70, starsAtStart: 1_000 - 70 - 30, score: 70 / Math.sqrt(900) };
    expect(measureTrend(1_000, open, '24h', new Date('2026-12-27T20:00:00Z'))).toEqual(expected);
    expect(measureTrend(1_000, open, '24h', new Date('2026-12-28T00:18:00Z'))).toEqual(expected);
  });

  it('removes both the gain and the stars received since the window end from the starting stars', () => {
    const measure = measureTrend(1_000, history, '24h', new Date('2026-12-28T12:00:00Z'));
    // Sunday gained 1; Monday and Tuesday are after the window end.
    expect(measure).toEqual({ gain: 1, starsAtStart: 1_000 - 1 - 6, score: 1 / Math.sqrt(993) });
  });

  it('divides by the root of at least 100 starting stars', () => {
    const now = new Date('2026-12-27T12:00:00Z');
    const recent = [week('2026-12-20', [0, 0, 0, 0, 0, 0, 50])];
    expect(measureTrend(149, recent, '24h', now)).toEqual({ gain: 50, starsAtStart: 99, score: 5 });
    expect(measureTrend(450, recent, '24h', now)).toEqual({ gain: 50, starsAtStart: 400, score: 2.5 });
  });

  it('never yields negative starting stars when stars were removed since', () => {
    const recent = [week('2026-12-20', [0, 0, 0, 0, 0, 0, 50])];
    expect(measureTrend(30, recent, '24h', new Date('2026-12-27T12:00:00Z'))).toMatchObject({
      starsAtStart: 0,
      score: 5,
    });
  });

  it('covers every window and usual week with HISTORY_WEEKS weeks whatever the current weekday', () => {
    const days = (USUAL_WEEKS + 1) * 7;
    // Every tested time is in the week of the 27th: these are the most recent weeks that GitHub can return.
    const oneStarPerDay = Array.from({ length: HISTORY_WEEKS }, (_, index) => ({
      week: Date.parse('2026-12-27T00:00:00Z') / 1000 - index * 7 * 86_400,
      total: 7,
      days: [1, 1, 1, 1, 1, 1, 1],
    }));
    for (let hours = 0; hours < 7 * 24; hours++) {
      const now = new Date(Date.UTC(2026, 11, 27, hours));
      for (const window of TREND_WINDOWS) {
        expect(measureTrend(10_000, oneStarPerDay, window, now).gain).toBe(WINDOW_DAYS[window]);
      }
      expect(listDailyStars(oneStarPerDay, now, days)).toEqual(Array(days).fill(1));
    }
  });
});

describe('listDailyStars', () => {
  it('lists 30 complete days up to the last one, oldest first, with zeros before the history', () => {
    const now = new Date('2026-12-29T15:30:00Z');
    const dailyStars = listDailyStars(history, now);
    expect(dailyStars).toHaveLength(30);
    expect(dailyStars.slice(-10)).toEqual([700, 10, 20, 30, 40, 50, 60, 70, 1, 2]);
    expect(dailyStars.slice(0, 14)).toEqual(Array(14).fill(0));
    expect(lastCompleteDay(now)).toBe('2026-12-28');
  });

  it('closes a day at the same time as the windows, and adds up to their gain', () => {
    for (const time of ['2026-12-28T08:59:59.999Z', '2026-12-28T09:00:00Z']) {
      const now = new Date(time);
      const dailyStars = listDailyStars(history, now);
      for (const window of TREND_WINDOWS) {
        const gain = dailyStars.slice(-WINDOW_DAYS[window]).reduce((sum, stars) => sum + stars, 0);
        expect(gain).toBe(measureTrend(10_000, history, window, now).gain);
      }
    }
    expect(lastCompleteDay(new Date('2026-12-28T08:59:59.999Z'))).toBe('2026-12-26');
    expect(lastCompleteDay(new Date('2026-12-28T09:00:00Z'))).toBe('2026-12-27');
  });
});

describe('computeTrends', () => {
  const now = new Date('2026-12-27T12:00:00Z');

  it.each([
    ['24h', 20, '2026-12-20', 6],
    ['7d', 50, '2026-12-20', 0],
    ['14d', 80, '2026-12-13', 0],
    ['30d', 150, '2026-11-22', 5],
  ] as const)('is trending in %s from a gain of %i', (window, floor, sunday, dayIndex) => {
    // All the gain is on the first day of the window, so that shorter windows do not see it.
    const gainOf = (stars: number) => [
      week(
        sunday,
        Array.from({ length: 7 }, (_, i) => (i === dayIndex ? stars : 0))
      ),
    ];
    expect(computeTrends(10_000, gainOf(floor - 1), now)[window]).toBeUndefined();
    expect(computeTrends(10_000, gainOf(floor), now)[window]?.gain).toBe(floor);
  });

  it('only reports the windows in which the repository is trending', () => {
    const recent = [week('2026-12-20', [0, 0, 0, 0, 0, 0, 60])];
    expect(Object.keys(computeTrends(10_000, recent, now))).toEqual(['24h', '7d']);
    expect(computeTrends(10_000, [], now)).toEqual({});
  });
});
