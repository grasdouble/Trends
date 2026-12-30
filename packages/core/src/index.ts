export { GAIN_FLOORS, HISTORY_WEEKS, TREND_WINDOWS, WINDOW_DAYS, type TrendWindow } from './window.ts';
export { isDay } from './day.ts';
export type {
  CollectedRepository,
  DayIndex,
  EmergingRepository,
  Release,
  Repository,
  RepositoryDetails,
  SavedRepository,
  StarAcceleration,
  Trend,
  TrendingRepository,
  Trends,
  TrendsData,
} from './repository.ts';
export { computeFlag, type ActivitySignals, type Flag, type FlagLevel, type FlagReason } from './flag.ts';
export {
  addFilter,
  hasFilters,
  isLanguageFiltered,
  isTopicFiltered,
  narrowView,
  NO_FILTERS,
  removeFilter,
  toggleLanguage,
  toggleTopic,
  type Filters,
  type Ranked,
} from './filters.ts';
export { selectSimilar } from './similar.ts';
export { computeAcceleration, selectEmerging } from './emerging.ts';
export { createRankComparer, type RankChange } from './rank-change.ts';
export {
  computeTrends,
  lastCompleteDay,
  gainOf,
  listDailyStars,
  measureTrend,
  type StarWeek,
  type TrendMeasure,
} from './scoring.ts';
export { isWebUrl } from './website.ts';
export { buildTrendsData, type MeasuredRepository } from './trends-data.ts';
export {
  addCriterion,
  DEFAULT_PROFILE,
  findCriterion,
  hasTastes,
  removeCriterion,
  type Criterion,
  type Profile,
  type RepositoryCriteria,
} from './profile.ts';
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
  undoUnsave,
  unsaveRepository,
  USER_STATE_VERSION,
  UserStateImportError,
  type UserState,
} from './user-state.ts';
