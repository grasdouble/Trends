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

export type Trend = {
  /** Stars gained over the window. */
  gain: number;
  /** Trend score. */
  score: number;
};

/** Only holds the windows in which the repository is trending. */
export type Trends = Partial<Record<TrendWindow, Trend>>;

export type TrendingRepository = Repository & { trends: Trends };

/** JSON document published by the collector and read by the web app. */
export type TrendsData = {
  /** ISO 8601 UTC date-time. */
  generatedAt: string;
  repositories: TrendingRepository[];
};
