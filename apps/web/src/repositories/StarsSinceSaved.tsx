import type { SavedRepository } from '@grasdouble/trends_core';

import { formatDay, formatInteger } from '../format.ts';

export type StarsSinceSavedProps = {
  saved: SavedRepository;
  /** Stars in the current data. */
  stars: number;
  /** ISO 8601 date-time of the current data. */
  collectedAt: string;
};

export function StarsSinceSaved({ saved: { savedOn, stars: savedStars }, stars, collectedAt }: StarsSinceSavedProps) {
  const change = stars - savedStars;
  const isSameYear = savedOn?.slice(0, 4) === collectedAt.slice(0, 4);
  const since = savedOn ? `since ${formatDay(savedOn, isSameYear ? 'short' : 'medium')}` : 'since you saved it';
  if (change === 0) return `No new stars ${since}`;
  const amount = `${change > 0 ? '+' : ''}${formatInteger(change)} ${Math.abs(change) === 1 ? 'star' : 'stars'}`;
  return `${amount} ${since}`;
}
