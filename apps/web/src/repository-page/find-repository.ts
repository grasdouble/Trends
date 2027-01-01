import type { Repository, UserState } from '@grasdouble/trends_core';

import type { CurrentRepository } from '../data/current-repositories.ts';
import type { PastDay } from '../data/usePastDay.ts';
import type { TrendsDataState } from '../data/useTrendsData.ts';

export type FoundRepository =
  | { status: 'loading' }
  /** The data could not be loaded, and nothing else is known of the repository. */
  | { status: 'failed' }
  | { status: 'unknown' }
  /** Only known from what the **User** saved or dismissed. */
  | {
      status: 'snapshot';
      repository: Repository;
      /** False when the data could not be loaded or is partial: it may hold the repository. */
      isLeftOut: boolean;
    }
  | {
      status: 'collected';
      /** With the figures of `day`. */
      repository: CurrentRepository;
      /** The same repository in the latest data. */
      current: CurrentRepository | undefined;
      /** Whether it left the latest data. */
      isLeftOut: boolean;
      /** Date-time of the data with these figures. */
      collectedAt: string;
      /** Past day of the figures; null for the latest ones, even if a past day was asked for but is not available. */
      day: string | null;
    };

type Sources = {
  trends: TrendsDataState;
  /** Undefined until the data is loaded, as `currentRepositories`. */
  currentById: ReadonlyMap<number, CurrentRepository> | undefined;
  currentRepositories: readonly CurrentRepository[] | undefined;
  /** Whether a repository that is not among them really left the data. */
  canTellMissing: boolean;
  /** The latest data is partial, and what completes it is on its way. */
  isLastCompleteLoading: boolean;
  /** The past day asked for; null when none is, or when it is not published. */
  pastDay: PastDay | null;
  /** Repositories of that day, from both of its lists; undefined until it is loaded. */
  pastRepositories: readonly CurrentRepository[] | undefined;
  /** A past day is asked for, but the published days are not known yet. */
  isDayPending: boolean;
  userState: UserState;
};

/** What is known of the repository of a page, from an address that can come from anywhere. */
export function findRepository(
  fullName: string,
  {
    trends,
    currentById,
    currentRepositories,
    canTellMissing,
    isLastCompleteLoading,
    pastDay,
    pastRepositories,
    isDayPending,
    userState,
  }: Sources
): FoundRepository {
  // GitHub ignores the case of names.
  const key = fullName.toLowerCase();
  const isIt = (repository: Repository) => repository.fullName.toLowerCase() === key;

  if (trends.status === 'loading' || (isDayPending && trends.status === 'ready')) return { status: 'loading' };
  if (pastDay?.ranking.status === 'loading') return { status: 'loading' };
  if (pastDay?.ranking.status === 'ready') {
    const { generatedAt } = pastDay.ranking.data;
    const repository = pastRepositories?.find(isIt);
    if (repository) {
      const current = currentById?.get(repository.id);
      const isLeftOut = !current && canTellMissing;
      return { status: 'collected', repository, current, isLeftOut, collectedAt: generatedAt, day: pastDay.day };
    }
  }

  const snapshot = [...userState.saved, ...userState.dismissed].find(isIt);
  // By id too: the repository can have another name since.
  const current = currentRepositories?.find(isIt) ?? (snapshot && currentById?.get(snapshot.id));
  if (current && trends.status === 'ready') {
    const collectedAt = current.collectedAt ?? trends.data.generatedAt;
    return { status: 'collected', repository: current, current, isLeftOut: false, collectedAt, day: null };
  }
  if (isLastCompleteLoading) return { status: 'loading' };
  if (snapshot) return { status: 'snapshot', repository: snapshot, isLeftOut: canTellMissing };
  return { status: trends.status === 'ready' ? 'unknown' : 'failed' };
}
