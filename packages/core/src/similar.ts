import type { Repository } from './repository.ts';
import type { UserState } from './user-state.ts';
import { createMatcher } from './profile.ts';

const MAX_SIMILAR = 5;

/**
 * The repositories that share the most topics with this one, then those that share its language, then the most starred
 * ones. A repository that shares neither is not similar. **Suspect**, excluded and dismissed ones are left out.
 */
export function selectSimilar<T extends Repository>(
  repository: Repository,
  candidates: readonly T[],
  { profile, dismissed }: Pick<UserState, 'profile' | 'dismissed'>
): T[] {
  const topics = new Set(repository.topics.map((topic) => topic.toLowerCase()));
  const language = repository.language?.toLowerCase();
  const isExcluded = createMatcher(profile.exclusions);
  const leftOutIds = new Set([repository.id, ...dismissed.map(({ id }) => id)]);

  const similar: { candidate: T; sharedTopics: number; sharesLanguage: boolean }[] = [];
  for (const candidate of candidates) {
    const sharedTopics = candidate.topics.filter((topic) => topics.has(topic.toLowerCase())).length;
    const sharesLanguage = language !== undefined && candidate.language?.toLowerCase() === language;
    if (sharedTopics === 0 && !sharesLanguage) continue;
    if (leftOutIds.has(candidate.id) || candidate.flag?.level === 'suspect' || isExcluded(candidate)) continue;
    similar.push({ candidate, sharedTopics, sharesLanguage });
  }
  return similar
    .sort(
      (a, b) =>
        b.sharedTopics - a.sharedTopics ||
        Number(b.sharesLanguage) - Number(a.sharesLanguage) ||
        b.candidate.stars - a.candidate.stars ||
        a.candidate.id - b.candidate.id
    )
    .slice(0, MAX_SIMILAR)
    .map(({ candidate }) => candidate);
}
