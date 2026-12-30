export { GAIN_FLOORS, HISTORY_WEEKS, TREND_WINDOWS, USUAL_WEEKS, WINDOW_DAYS, type TrendWindow } from './window.ts';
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
export {
  computeFlag,
  FLAG_THRESHOLDS,
  SUSPECT_OTHER_SIGNALS,
  type ActivitySignals,
  type Flag,
  type FlagLevel,
  type FlagReason,
} from './flag.ts';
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
export { computeAcceleration, EMERGING_THRESHOLDS, selectEmerging } from './emerging.ts';
export { createRankComparer, type RankChange } from './rank-change.ts';
export {
  computeTrends,
  computeTrendScore,
  DAY_CLOSED_AFTER_HOURS,
  lastCompleteDay,
  gainOf,
  listDailyStars,
  measureTrend,
  MIN_SCORED_STARS,
  type StarWeek,
  type TrendMeasure,
} from './scoring.ts';
export { isWebUrl } from './website.ts';
export { buildTrendsData, capTrendsData, type MeasuredRepository } from './trends-data.ts';
export {
  POOL_LIMIT,
  PUBLISHED_LIMITS,
  SWEEP_LIMIT,
  SWEEP_RECENT_PUSH_DAYS,
  SWEEP_TIERS,
  type SweepTier,
} from './collection.ts';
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
