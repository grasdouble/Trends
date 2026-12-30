export type Settings = {
  /** Reads https://github.com/trending once per run as an extra candidate source. Set to `false` to stop. */
  useTrendingPage: boolean;
};

export const SETTINGS: Settings = {
  useTrendingPage: true,
};

/** Days a repository stays in the pool without being discovered again. */
export const RETENTION_DAYS = 30;

/** Days of history offered by the web app, up to the latest one collected. */
export const PUBLISHED_DAYS = 90;

/**
 * Longest collection. It typically takes about half an hour, but it may wait for the hourly budget of `GITHUB_TOKEN`, 1,000 REST
 * requests, to be renewed. What is not measured by then is left out. Keep it below the timeout of each job.
 */
export const COLLECTION_BUDGET_MS = 150 * 60_000;

/** Longest sweep, about twice what it should take. It runs while the hourly budget is renewed. */
export const SWEEP_BUDGET_MS = 40 * 60_000;

export const USER_AGENT = 'grasdouble-trends-collector (+https://github.com/grasdouble/Trends)';
