import type { Repository } from './repository.ts';
import type { TrendWindow } from './window.ts';

export type RepositoryCriteria = {
  languages: string[];
  topics: string[];
};

export type Profile = {
  /** Select what **For you** shows. */
  tastes: RepositoryCriteria;
  /** Remove repositories from every view. */
  exclusions: RepositoryCriteria;
  defaultWindow: TrendWindow;
};

/** One language or topic. */
export type Criterion = { kind: keyof RepositoryCriteria; value: string };

type CriteriaGroup = 'tastes' | 'exclusions';

export const DEFAULT_PROFILE: Profile = {
  tastes: { languages: [], topics: [] },
  exclusions: { languages: [], topics: [] },
  defaultWindow: '7d',
};

export function hasTastes({ tastes }: Profile): boolean {
  return tastes.languages.length + tastes.topics.length > 0;
}

/** The criterion as it is written in the list, which ignores case; undefined when it is not listed. */
export function findCriterion(criteria: RepositoryCriteria, { kind, value }: Criterion): string | undefined {
  const key = value.toLowerCase();
  return criteria[kind].find((candidate) => candidate.toLowerCase() === key);
}

export function addCriterion(profile: Profile, group: CriteriaGroup, criterion: Criterion): Profile {
  const criteria = profile[group];
  if (findCriterion(criteria, criterion) !== undefined) return profile;
  const { kind, value } = criterion;
  return { ...profile, [group]: { ...criteria, [kind]: [...criteria[kind], value] } };
}

export function removeCriterion(profile: Profile, group: CriteriaGroup, { kind, value }: Criterion): Profile {
  const criteria = profile[group];
  const key = value.toLowerCase();
  const values = criteria[kind].filter((candidate) => candidate.toLowerCase() !== key);
  return { ...profile, [group]: { ...criteria, [kind]: values } };
}

/** Case-insensitive predicate: true when the language or any topic of a repository is listed. */
export function createMatcher(criteria: RepositoryCriteria): (repository: Repository) => boolean {
  const languages = new Set(criteria.languages.map((language) => language.toLowerCase()));
  const topics = new Set(criteria.topics.map((topic) => topic.toLowerCase()));
  return (repository) =>
    (repository.language !== null && languages.has(repository.language.toLowerCase())) ||
    repository.topics.some((topic) => topics.has(topic.toLowerCase()));
}
