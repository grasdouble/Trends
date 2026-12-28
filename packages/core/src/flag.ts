/** By decreasing severity. */
export const FLAG_LEVELS = ['suspect', 'caution'] as const;
export type FlagLevel = (typeof FLAG_LEVELS)[number];

export const FLAG_REASONS = ['few-forks', 'few-contributions', 'few-watchers', 'new-owner'] as const;
export type FlagReason = (typeof FLAG_REASONS)[number];

/** Says that the activity of a repository does not match its stars, never why. */
export type Flag = {
  level: FlagLevel;
  reasons: FlagReason[];
};

/** Public counters of a repository, all read at the same time. */
export type ActivitySignals = {
  stars: number;
  forks: number;
  /** Issues and pull requests, open or closed; `null` when issues are disabled. */
  contributions: number | null;
  watchers: number;
  /** ISO 8601 date-time. */
  createdAt: string;
  /** ISO 8601 date-time of the owner's account; `null` when the owner is not a person. */
  ownerCreatedAt: string | null;
};

const MIN_FORKS_PER_1000_STARS = 10;
const MIN_CONTRIBUTIONS_PER_1000_STARS = 5;
const MIN_WATCHERS_PER_1000_STARS = 0.5;
const NEW_OWNER_MS = 30 * 86_400_000;

/** `undefined` when the activity matches the stars. */
export function computeFlag(signals: ActivitySignals): Flag | undefined {
  const { stars, forks, contributions, watchers, createdAt, ownerCreatedAt } = signals;
  const isBelow = (count: number, minPer1000Stars: number) => count * 1000 < minPer1000Stars * stars;

  const fewForks = isBelow(forks, MIN_FORKS_PER_1000_STARS);
  const fewContributions = contributions !== null && isBelow(contributions, MIN_CONTRIBUTIONS_PER_1000_STARS);
  const fewWatchers = isBelow(watchers, MIN_WATCHERS_PER_1000_STARS);
  const newOwner = ownerCreatedAt !== null && isNewOwner(Date.parse(createdAt) - Date.parse(ownerCreatedAt));

  const others: FlagReason[] = [];
  if (fewContributions) others.push('few-contributions');
  if (fewWatchers) others.push('few-watchers');
  if (newOwner) others.push('new-owner');

  if (fewForks && others.length > 0) {
    return { level: others.length >= 2 ? 'suspect' : 'caution', reasons: ['few-forks', ...others] };
  }
  return fewContributions && fewWatchers ? { level: 'caution', reasons: others } : undefined;
}

/** A negative age means that the repository was transferred to an account created after it. */
function isNewOwner(ageMs: number): boolean {
  return ageMs >= 0 && ageMs < NEW_OWNER_MS;
}
