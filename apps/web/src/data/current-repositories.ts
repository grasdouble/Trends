import type { CollectedRepository, StarAcceleration, Trends, TrendsData } from '@grasdouble/trends_core';

/** Repository of the latest data, or of a past day, whichever of its lists it comes from. */
export type CurrentRepository = CollectedRepository & {
  trends?: Trends;
  emerging?: StarAcceleration;
  /** Date-time of the data its figures come from, when it is not the latest: see `indexRepositories`. */
  collectedAt?: string;
};

/**
 * The repositories of the latest data, by id.
 * @param lastComplete while the latest data is partial, the last complete one: what is still missing keeps its figures
 */
export function indexRepositories(
  latest: TrendsData,
  lastComplete: TrendsData | undefined
): ReadonlyMap<number, CurrentRepository> {
  const byId = byIdOf(latest);
  if (!lastComplete) return byId;
  for (const [id, repository] of byIdOf(lastComplete)) {
    if (!byId.has(id)) byId.set(id, { ...repository, collectedAt: lastComplete.generatedAt });
  }
  return byId;
}

/** The repositories of both lists, by id: one that is in both has the measures of both. */
export function byIdOf({ repositories, emerging }: TrendsData): Map<number, CurrentRepository> {
  const byId = new Map<number, CurrentRepository>(emerging?.map((repository) => [repository.id, repository]));
  for (const repository of repositories) {
    const measure = byId.get(repository.id)?.emerging;
    byId.set(repository.id, measure ? { ...repository, emerging: measure } : repository);
  }
  return byId;
}

/**
 * Day of the stars to save with a repository; undefined for those of the latest data.
 * @param displayedAt date-time of the data on display, for a repository that left the latest one
 */
export function starsDay(current: CurrentRepository | undefined, displayedAt: string): string | undefined {
  return (current ? current.collectedAt : displayedAt)?.slice(0, 10);
}
