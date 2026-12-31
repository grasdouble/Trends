/** Candidates of the searches, the trending page and the previous runs measured per collection. */
export const POOL_LIMIT = 900;

/** Repositories of the sweep measured per collection, on top of the others. */
export const SWEEP_LIMIT = 2_200;

/** Repositories whose stars the sweep reads: those that match any of these. */
export type SweepTier = {
  minAgeDays: number;
  maxAgeDays: number;
  minStars: number;
  /** Which last pushes count: within `SWEEP_RECENT_PUSH_DAYS`, or before. Any when absent. */
  lastPush?: 'recent' | 'older';
};

export const SWEEP_RECENT_PUSH_DAYS = 7;

export const SWEEP_TIERS: readonly SweepTier[] = [
  { minAgeDays: 0, maxAgeDays: 30, minStars: 50 },
  { minAgeDays: 30, maxAgeDays: 180, minStars: 50, lastPush: 'recent' },
  { minAgeDays: 30, maxAgeDays: 180, minStars: 100, lastPush: 'older' },
  { minAgeDays: 180, maxAgeDays: 365, minStars: 300, lastPush: 'recent' },
];

/** Most repositories published, **Suspect** ones aside: they come on top. */
export const PUBLISHED_LIMITS = { trending: 1_000, emerging: 500 };
