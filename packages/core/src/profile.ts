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

export const DEFAULT_PROFILE: Profile = {
  tastes: { languages: [], topics: [] },
  exclusions: { languages: [], topics: [] },
  defaultWindow: '7d',
};

export function hasTastes({ tastes }: Profile): boolean {
  return tastes.languages.length + tastes.topics.length > 0;
}

/** Case-insensitive predicate: true when the language or any topic of a repository is listed. */
export function createMatcher(criteria: RepositoryCriteria): (repository: Repository) => boolean {
  const languages = new Set(criteria.languages.map((language) => language.toLowerCase()));
  const topics = new Set(criteria.topics.map((topic) => topic.toLowerCase()));
  return (repository) =>
    (repository.language !== null && languages.has(repository.language.toLowerCase())) ||
    repository.topics.some((topic) => topics.has(topic.toLowerCase()));
}
