export type Settings = {
  /** Reads https://github.com/trending once per run as an extra candidate source. Set to `false` to stop. */
  useTrendingPage: boolean;
};

export const SETTINGS: Settings = {
  useTrendingPage: true,
};

/** Repositories measured per run: one REST request each, within the 1,000 per hour granted to `GITHUB_TOKEN`. */
export const POOL_LIMIT = 900;

/** Days a repository stays in the pool without being discovered again. */
export const RETENTION_DAYS = 30;

/** Days of history offered by the web app, up to the latest one collected. */
export const PUBLISHED_DAYS = 90;

export const USER_AGENT = 'grasdouble-trends-collector (+https://github.com/grasdouble/Trends)';
