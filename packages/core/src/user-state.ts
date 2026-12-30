import type { Flag, FlagLevel, FlagReason } from './flag.ts';
import type { Profile, RepositoryCriteria } from './profile.ts';
import type { Repository, SavedRepository } from './repository.ts';
import type { TrendWindow } from './window.ts';
import { isDay } from './day.ts';
import { FLAG_LEVELS, FLAG_REASONS } from './flag.ts';
import { DEFAULT_PROFILE } from './profile.ts';
import { TREND_WINDOWS } from './window.ts';

export type UserState = {
  profile: Profile;
  /** Snapshots, most recently saved first. */
  saved: SavedRepository[];
  /** Snapshots, most recently dismissed first. */
  dismissed: Repository[];
};

export const USER_STATE_VERSION = 1;

/** Thrown when an imported file is not a valid user state; the message says where it is malformed. */
export class UserStateImportError extends Error {
  override name = 'UserStateImportError';
}

/** State of a new user: default profile, nothing saved nor dismissed. */
export function createUserState(): UserState {
  return { profile: DEFAULT_PROFILE, saved: [], dismissed: [] };
}

/**
 * Changes nothing when the repository is already saved: the stars it had then are what its progress is measured from.
 * @param savedOn see `SavedRepository`
 */
export function saveRepository(state: UserState, repository: Repository, savedOn?: string): UserState {
  if (state.saved.some(({ id }) => id === repository.id)) return state;
  return { ...state, saved: [{ ...toSnapshot(repository), ...(savedOn && { savedOn }) }, ...state.saved] };
}

/** Puts back what `unsaveRepository` removed, as it was stored and where it was, unless it has been saved again since. */
export function undoUnsave(state: UserState, entry: SavedRepository, index: number): UserState {
  if (state.saved.some(({ id }) => id === entry.id)) return state;
  return { ...state, saved: state.saved.toSpliced(index, 0, entry) };
}

export function unsaveRepository(state: UserState, id: number): UserState {
  return { ...state, saved: without(state.saved, id) };
}

export function dismissRepository(state: UserState, repository: Repository): UserState {
  return { ...state, dismissed: [toSnapshot(repository), ...without(state.dismissed, repository.id)] };
}

export function restoreRepository(state: UserState, id: number): UserState {
  return { ...state, dismissed: without(state.dismissed, id) };
}

export function exportUserState({ profile, saved, dismissed }: UserState): string {
  return JSON.stringify({ version: USER_STATE_VERSION, profile, saved, dismissed }, null, 2);
}

/** @throws {UserStateImportError} when the file is malformed or of another version */
export function importUserState(json: string): UserState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (cause) {
    throw new UserStateImportError('The file is not valid JSON', { cause });
  }
  const root = readObject(parsed, 'root');
  if (root.version !== USER_STATE_VERSION) fail('version', String(USER_STATE_VERSION));
  return {
    profile: readProfile(root.profile, 'profile'),
    saved: readRepositories(root.saved, 'saved', readSavedRepository),
    dismissed: readRepositories(root.dismissed, 'dismissed', readRepository),
  };
}

function without<T extends Repository>(repositories: T[], id: number): T[] {
  return repositories.filter((repository) => repository.id !== id);
}

/** Drops anything beyond the snapshot, such as the trends of a trending repository. */
function toSnapshot({ id, fullName, url, description, language, topics, stars, flag }: Repository): Repository {
  return { id, fullName, url, description, language, topics, stars, ...(flag && { flag }) };
}

function fail(path: string, expected: string): never {
  throw new UserStateImportError(`Invalid ${path}: expected ${expected}`);
}

function readObject(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(path, 'an object');
  return value as Record<string, unknown>;
}

function readArray<T>(value: unknown, path: string, readItem: (item: unknown, path: string) => T): T[] {
  if (!Array.isArray(value)) fail(path, 'an array');
  return value.map((item, index) => readItem(item, `${path}[${index}]`));
}

function readString(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.trim() === '') fail(path, 'a non-empty string');
  return value;
}

function readInteger(value: unknown, path: string, min: number): number {
  if (!Number.isSafeInteger(value) || (value as number) < min) fail(path, `an integer of at least ${min}`);
  return value as number;
}

function readCriteria(value: unknown, path: string): RepositoryCriteria {
  const criteria = readObject(value, path);
  return {
    languages: readArray(criteria.languages, `${path}.languages`, readString),
    topics: readArray(criteria.topics, `${path}.topics`, readString),
  };
}

function readProfile(value: unknown, path: string): Profile {
  const profile = readObject(value, path);
  const defaultWindow = profile.defaultWindow as TrendWindow;
  if (!TREND_WINDOWS.includes(defaultWindow)) fail(`${path}.defaultWindow`, `one of ${TREND_WINDOWS.join(', ')}`);
  return {
    tastes: readCriteria(profile.tastes, `${path}.tastes`),
    exclusions: readCriteria(profile.exclusions, `${path}.exclusions`),
    defaultWindow,
  };
}

function readRepositories<T extends Repository>(
  value: unknown,
  path: string,
  readItem: (item: unknown, path: string) => T
): T[] {
  const repositories = readArray(value, path, readItem);
  if (new Set(repositories.map(({ id }) => id)).size !== repositories.length) fail(path, 'unique repository ids');
  return repositories;
}

function readFlag(value: unknown, path: string): Flag {
  const flag = readObject(value, path);
  const level = flag.level as FlagLevel;
  if (!FLAG_LEVELS.includes(level)) fail(`${path}.level`, `one of ${FLAG_LEVELS.join(', ')}`);
  return { level, reasons: readArray(flag.reasons, `${path}.reasons`, readFlagReason) };
}

function readFlagReason(value: unknown, path: string): FlagReason {
  if (!FLAG_REASONS.includes(value as FlagReason)) fail(path, `one of ${FLAG_REASONS.join(', ')}`);
  return value as FlagReason;
}

function readSavedRepository(value: unknown, path: string): SavedRepository {
  const repository = readRepository(value, path);
  const { savedOn } = value as Record<string, unknown>;
  if (savedOn === undefined) return repository;
  if (typeof savedOn !== 'string' || !isDay(savedOn)) fail(`${path}.savedOn`, 'a day as YYYY-MM-DD');
  return { ...repository, savedOn };
}

function readRepository(value: unknown, path: string): Repository {
  const repository = readObject(value, path);
  const url = readString(repository.url, `${path}.url`);
  // The url ends up in a link: an imported file must not be able to smuggle in `javascript:` or another site.
  if (!url.startsWith('https://github.com/')) fail(`${path}.url`, 'a https://github.com/ url');
  const { description, language } = repository;
  if (description !== null && typeof description !== 'string') fail(`${path}.description`, 'a string or null');
  return {
    id: readInteger(repository.id, `${path}.id`, 1),
    fullName: readString(repository.fullName, `${path}.fullName`),
    url,
    description,
    language: language === null ? null : readString(language, `${path}.language`),
    topics: readArray(repository.topics, `${path}.topics`, readString),
    stars: readInteger(repository.stars, `${path}.stars`, 0),
    // Absent from the files exported before flags existed, and from repositories without one.
    ...(repository.flag !== undefined && { flag: readFlag(repository.flag, `${path}.flag`) }),
  };
}
