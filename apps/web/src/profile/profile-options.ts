import type { Criterion, RepositoryCriteria, TrendingRepository } from '@grasdouble/trends_core';

/** Languages and topics present in the data, most frequent first. */
export function collectProfileOptions(repositories: readonly TrendingRepository[]): RepositoryCriteria {
  const languages = new Map<string, number>();
  const topics = new Map<string, number>();
  const count = (counts: Map<string, number>, value: string) => counts.set(value, (counts.get(value) ?? 0) + 1);
  for (const repository of repositories) {
    if (repository.language !== null) count(languages, repository.language);
    for (const topic of repository.topics) count(topics, topic);
  }
  return { languages: byFrequency(languages), topics: byFrequency(topics) };
}

function byFrequency(counts: Map<string, number>): string[] {
  return [...counts].sort(([a, countA], [b, countB]) => countB - countA || a.localeCompare(b)).map(([value]) => value);
}

/** A filter written as the settings would: one from a link can have another case than the data. */
export function filterToCriterion(
  { kind, value }: Criterion,
  repositories: readonly TrendingRepository[] | undefined
): Criterion {
  const key = value.toLowerCase();
  if (kind === 'topics') return { kind, value: key };
  const known = repositories?.find(({ language }) => language?.toLowerCase() === key)?.language;
  return { kind, value: known ?? toLanguage(value) };
}

/** Languages have no restricted alphabet: `C++`, `Jupyter Notebook`. */
export function toLanguage(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

/** GitHub topics only hold lowercase letters, digits and hyphens. */
export function toTopic(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]/g, '');
}
