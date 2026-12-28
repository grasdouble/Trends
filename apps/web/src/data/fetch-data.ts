import type { DayIndex, TrendsData } from '@grasdouble/trends_core';

export type FetchedTrends =
  /** The file does not exist. */
  { status: 'missing' } | { status: 'error' } | { status: 'ready'; data: TrendsData };

const fetchFile = (file: string, signal?: AbortSignal) =>
  fetch(`${import.meta.env.BASE_URL}data/${file}`, { cache: 'no-cache', signal });

async function fetchTrends(file: string, signal?: AbortSignal): Promise<FetchedTrends> {
  try {
    const response = await fetchFile(file, signal);
    if (response.status === 404) return { status: 'missing' };
    if (!response.ok) return { status: 'error' };
    return { status: 'ready', data: (await response.json()) as TrendsData };
  } catch {
    return { status: 'error' };
  }
}

export const fetchLatest = (signal?: AbortSignal) => fetchTrends('trends.json', signal);
export const fetchDay = (day: string, signal: AbortSignal) => fetchTrends(`days/${day}.json`, signal);

/** Most recent first; `null` when the list is missing or cannot be loaded. */
export async function fetchDays(signal?: AbortSignal): Promise<string[] | null> {
  try {
    const response = await fetchFile('days/index.json', signal);
    return response.ok ? ((await response.json()) as DayIndex).days : null;
  } catch {
    return null;
  }
}
