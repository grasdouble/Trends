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
  /** Only the sweep found it: it may not take the place of the others. */
  fromSweep?: boolean;
};

/** Whether the entry was discovered recently enough to be measured again. */
export function isRetained({ lastDiscoveredAt }: PoolEntry, now: Date): boolean {
  return Date.parse(lastDiscoveredAt) >= now.getTime() - RETENTION_DAYS * 86_400_000;
}

type PoolInput = {
  /** By decreasing priority; may contain duplicates. */
  discovered: readonly Candidate[];
  previous: readonly PoolEntry[];
  now: Date;
  limit: number;
};

/**
 * Today's discoveries first, then the previous entries still within retention, up to the limit: the Emerging ones, whose
 * score can be 0, then the others, each by descending score. Those of the sweep are chosen apart.
 */
export function selectPool({ discovered, previous, now, limit }: PoolInput): PoolEntry[] {
  const previousById = new Map(previous.map((entry) => [entry.id, entry]));
  const pool = new Map<number, PoolEntry>();
  for (const { id, nodeId } of discovered) {
    if (!pool.has(id)) {
      pool.set(id, {
        bestScore: 0,
        ...previousById.get(id),
        id,
        nodeId,
        lastDiscoveredAt: now.toISOString(),
        fromSweep: undefined,
      });
    }
  }

  const retained = previous
    .filter((entry) => !pool.has(entry.id) && !entry.fromSweep && isRetained(entry, now))
    .sort(
      (a, b) =>
        Number(b.isEmerging ?? false) - Number(a.isEmerging ?? false) || b.bestScore - a.bestScore || a.id - b.id
    );

  return [...pool.values(), ...retained].slice(0, limit);
}
