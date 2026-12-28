export const TREND_WINDOWS = ['24h', '7d', '14d', '30d'] as const;

/** A **Window** of the glossary; the prefix avoids shadowing the DOM `Window` type. */
export type TrendWindow = (typeof TREND_WINDOWS)[number];

/** Number of complete days each window covers, as GitHub counts them. */
export const WINDOW_DAYS: Readonly<Record<TrendWindow, number>> = { '24h': 1, '7d': 7, '14d': 14, '30d': 30 };

/** Minimum stars gained over a window for a repository to be trending in it. */
export const GAIN_FLOORS: Readonly<Record<TrendWindow, number>> = { '24h': 20, '7d': 50, '14d': 80, '30d': 150 };

/**
 * Weeks of star history needed to measure every window: 30 complete days plus up to two
 * days not counted yet span up to 6 Sunday-based weeks.
 */
export const HISTORY_WEEKS = 6;
