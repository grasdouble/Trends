import type { Criterion } from './profile.ts';
import type { Recommendation } from './recommendations.ts';

/** Languages and topics narrowing a view for a while; they never touch the **Profile**. */
export type Filters = {
  /** A repository has a single language: two of them would match nothing. */
  language: string | null;
  topics: readonly string[];
};

export const NO_FILTERS: Filters = { language: null, topics: [] };

export type RankedRecommendation = Recommendation & {
  /** Position in the whole view, starting at 1. */
  rank: number;
};

const isSame = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function hasFilters({ language, topics }: Filters): boolean {
  return language !== null || topics.length > 0;
}

export function isLanguageFiltered({ language }: Filters, candidate: string): boolean {
  return language !== null && isSame(language, candidate);
}

export function isTopicFiltered({ topics }: Filters, candidate: string): boolean {
  return topics.some((topic) => isSame(topic, candidate));
}

/** Removes the language when it is the current filter; otherwise takes the place of the current one. */
export function toggleLanguage(filters: Filters, language: string): Filters {
  return { ...filters, language: isLanguageFiltered(filters, language) ? null : language };
}

export function toggleTopic(filters: Filters, topic: string): Filters {
  const topics = isTopicFiltered(filters, topic)
    ? filters.topics.filter((candidate) => !isSame(candidate, topic))
    : [...filters.topics, topic];
  return { ...filters, topics };
}

/** Leaves the filters as they are when it is already one of them, or when another language is: there is only one. */
export function addFilter(filters: Filters, { kind, value }: Criterion): Filters {
  if (kind === 'languages') return filters.language === null ? { ...filters, language: value } : filters;
  return isTopicFiltered(filters, value) ? filters : { ...filters, topics: [...filters.topics, value] };
}

export function removeFilter(filters: Filters, { kind, value }: Criterion): Filters {
  return kind === 'languages'
    ? { ...filters, language: null }
    : { ...filters, topics: filters.topics.filter((topic) => !isSame(topic, value)) };
}

/**
 * Keeps the recommendations that match every filter and every word of the search, ignoring case, with the rank
 * they have among all the given ones. A word can be anywhere in the full name, the description or a topic.
 */
export function narrowRecommendations(
  recommendations: readonly Recommendation[],
  search: string,
  filters: Filters
): RankedRecommendation[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const narrowed: RankedRecommendation[] = [];
  for (const [index, { repository, trend }] of recommendations.entries()) {
    const { fullName, description, language, topics } = repository;
    if (filters.language !== null && (language === null || !isSame(language, filters.language))) continue;
    if (!filters.topics.every((filter) => topics.some((topic) => isSame(topic, filter)))) continue;
    if (words.length > 0) {
      // No word holds a line break: none can match across two fields.
      const text = [fullName, description ?? '', ...topics].join('\n').toLowerCase();
      if (!words.every((word) => text.includes(word))) continue;
    }
    narrowed.push({ repository, trend, rank: index + 1 });
  }
  return narrowed;
}
