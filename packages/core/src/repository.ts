import type { Flag } from './flag.ts';
import type { TrendWindow } from './window.ts';

/** Snapshot of a public GitHub repository, enough to display it on its own. */
export type Repository = {
  /** Numeric GitHub id: the identity of the repository, stable across renames. */
  id: number;
  /** `owner/name` */
  fullName: string;
  url: string;
  description: string | null;
  language: string | null;
  topics: string[];
  /** Total stars when the snapshot was taken. */
  stars: number;
  /** Only present when the activity did not match the stars when the snapshot was taken. */
  flag?: Flag;
};

export type SavedRepository = Repository & {
  /**
   * Day from which its stars are compared, as `YYYY-MM-DD`: the one it was saved, or the past day whose stars were saved
   * because the current data did not have it. Absent from what was saved before this date existed.
   */
  savedOn?: string;
};

export type Trend = {
  /** Stars gained over the window. */
  gain: number;
  /** Trend score. */
  score: number;
};

/** Only holds the windows in which the repository is trending. */
export type Trends = Partial<Record<TrendWindow, Trend>>;

/** What is only known about a repository of the data, never kept in a snapshot. Absent from older data. */
export type RepositoryDetails = {
  /** Day of the creation, as `YYYY-MM-DD`. */
  createdOn?: string;
  /** Day of the last push, as `YYYY-MM-DD`. */
  pushedOn?: string;
  /** SPDX identifier, or `Other`; `null` when the repository has none. */
  license?: string | null;
  website?: string;
};

export type TrendingRepository = Repository &
  RepositoryDetails & {
    trends: Trends;
    /** New stars of each of the last 30 complete days, oldest first. Absent from older data. */
    dailyStars?: number[];
  };

/** JSON document published by the collector and read by the web app. */
export type TrendsData = {
  /** ISO 8601 UTC date-time. Its date is the day of the ranking. */
  generatedAt: string;
  repositories: TrendingRepository[];
};

/** JSON document listing the days whose ranking is published. */
export type DayIndex = {
  /** UTC days as `YYYY-MM-DD`, most recent first. A day without data is absent. */
  days: string[];
};
