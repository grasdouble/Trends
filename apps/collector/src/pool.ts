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
};

type PoolInput = {
  /** By decreasing priority; may contain duplicates. */
  discovered: readonly Candidate[];
  previous: readonly PoolEntry[];
  now: Date;
  limit: number;
};

/** Today's discoveries first, then the previous entries still within retention by descending score, up to the limit. */
export function selectPool({ discovered, previous, now, limit }: PoolInput): PoolEntry[] {
  const previousScores = new Map(previous.map(({ id, bestScore }) => [id, bestScore]));
  const pool = new Map<number, PoolEntry>();
  for (const { id, nodeId } of discovered) {
    if (!pool.has(id)) {
      pool.set(id, { id, nodeId, lastDiscoveredAt: now.toISOString(), bestScore: previousScores.get(id) ?? 0 });
    }
  }

  const oldest = now.getTime() - RETENTION_DAYS * 86_400_000;
  const retained = previous
    .filter(({ id, lastDiscoveredAt }) => !pool.has(id) && Date.parse(lastDiscoveredAt) >= oldest)
    .sort((a, b) => b.bestScore - a.bestScore || a.id - b.id);

  return [...pool.values(), ...retained].slice(0, limit);
}
