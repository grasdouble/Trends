export { GAIN_FLOORS, HISTORY_WEEKS, TREND_WINDOWS, WINDOW_DAYS, type TrendWindow } from './window.ts';
export type { DayIndex, Repository, Trend, TrendingRepository, Trends, TrendsData } from './repository.ts';
export { computeFlag, type ActivitySignals, type Flag, type FlagLevel, type FlagReason } from './flag.ts';
export {
  hasFilters,
  isLanguageFiltered,
  isTopicFiltered,
  narrowRecommendations,
  NO_FILTERS,
  toggleLanguage,
  toggleTopic,
  type Filters,
  type RankedRecommendation,
} from './filters.ts';
export { computeTrends, measureTrend, type StarWeek, type TrendMeasure } from './scoring.ts';
export { buildTrendsData, type MeasuredRepository } from './trends-data.ts';
export { DEFAULT_PROFILE, hasTastes, type Profile, type RepositoryCriteria } from './profile.ts';
export {
  onlySuspects,
  rankTrending,
  selectAll,
  selectForYou,
  withoutSuspects,
  type Recommendation,
} from './recommendations.ts';
export {
  createUserState,
  dismissRepository,
  exportUserState,
  importUserState,
  restoreRepository,
  saveRepository,
  unsaveRepository,
  USER_STATE_VERSION,
  UserStateImportError,
  type UserState,
} from './user-state.ts';
