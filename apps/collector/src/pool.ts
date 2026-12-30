import { RETENTION_DAYS } from './settings.ts';

export type Candidate = {
  /** Numeric GitHub id. */
  id: number;
  /** GraphQL id. */
  nodeId: string;
};

/** Repository to measure, persisted in `pool.json` between runs. */
export type PoolEntry = Candidate & {
  /** ISO 8601 date-time of the last run in which a source returned the repository. */
  lastDiscoveredAt: string;
  /** Best Trend score over all windows when last measured, 0 when it was not trending, never measured or Suspect. */
  bestScore: number;
  /** Whether it was Emerging, and not Suspect, when last measured. Absent when it was not, and from older pools. */
  isEmerging?: boolean;
};

type PoolInput = {
  /** By decreasing priority; may contain duplicates. */
  discovered: readonly Candidate[];
  previous: readonly PoolEntry[];
  now: Date;
  limit: number;
};

/**
 * Today's discoveries first, then the previous entries still within retention, up to the limit: the Emerging ones, whose
 * score can be 0, then the others, each by descending score.
 */
export function selectPool({ discovered, previous, now, limit }: PoolInput): PoolEntry[] {
  const previousById = new Map(previous.map((entry) => [entry.id, entry]));
  const pool = new Map<number, PoolEntry>();
  for (const { id, nodeId } of discovered) {
    if (!pool.has(id)) {
      pool.set(id, { bestScore: 0, ...previousById.get(id), id, nodeId, lastDiscoveredAt: now.toISOString() });
    }
  }

  const oldest = now.getTime() - RETENTION_DAYS * 86_400_000;
  const retained = previous
    .filter(({ id, lastDiscoveredAt }) => !pool.has(id) && Date.parse(lastDiscoveredAt) >= oldest)
    .sort(
      (a, b) =>
        Number(b.isEmerging ?? false) - Number(a.isEmerging ?? false) || b.bestScore - a.bestScore || a.id - b.id
    );

  return [...pool.values(), ...retained].slice(0, limit);
}
