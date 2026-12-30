import type {
  CollectedRepository,
  Repository,
  StarAcceleration,
  TrendingRepository,
  Trends,
  UserState,
} from '@grasdouble/trends_core';

import type { PastDay } from '../data/usePastDay.ts';
import type { TrendsDataState } from '../data/useTrendsData.ts';

/** Repository of the latest data, whichever of its lists it comes from. */
export type CurrentRepository = CollectedRepository & { trends?: Trends; emerging?: StarAcceleration };

export type FoundRepository =
  | { status: 'loading' }
  /** The data could not be loaded, and nothing else is known of the repository. */
  | { status: 'failed' }
  | { status: 'unknown' }
  /** Only known from what the **User** saved or dismissed. */
  | {
      status: 'snapshot';
      repository: Repository;
      /** False when the data could not be loaded: it may hold the repository. */
      isLeftOut: boolean;
    }
  | {
      status: 'collected';
      /** With the figures of `day`. */
      repository: CurrentRepository;
      /** The same repository in the latest data. */
      current: CurrentRepository | undefined;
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
  /** The past day asked for; null when none is, or when it is not published. */
  pastDay: PastDay | null;
  /** A past day is asked for, but the published days are not known yet. */
  isDayPending: boolean;
  userState: UserState;
};

/** What is known of the repository of a page, from an address that can come from anywhere. */
export function findRepository(
  fullName: string,
  { trends, currentById, currentRepositories, pastDay, isDayPending, userState }: Sources
): FoundRepository {
  // GitHub ignores the case of names.
  const key = fullName.toLowerCase();
  const isIt = (repository: Repository) => repository.fullName.toLowerCase() === key;

  if (trends.status === 'loading' || (isDayPending && trends.status === 'ready')) return { status: 'loading' };
  if (pastDay?.ranking.status === 'loading') return { status: 'loading' };
  if (pastDay?.ranking.status === 'ready') {
    const { repositories, generatedAt } = pastDay.ranking.data;
    const repository: TrendingRepository | undefined = repositories.find(isIt);
    if (repository) {
      const current = currentById?.get(repository.id);
      return { status: 'collected', repository, current, collectedAt: generatedAt, day: pastDay.day };
    }
  }

  const snapshot = [...userState.saved, ...userState.dismissed].find(isIt);
  // By id too: the repository can have another name since.
  const current = currentRepositories?.find(isIt) ?? (snapshot && currentById?.get(snapshot.id));
  if (current && trends.status === 'ready') {
    return { status: 'collected', repository: current, current, collectedAt: trends.data.generatedAt, day: null };
  }
  if (snapshot) return { status: 'snapshot', repository: snapshot, isLeftOut: trends.status === 'ready' };
  return { status: trends.status === 'ready' ? 'unknown' : 'failed' };
}
