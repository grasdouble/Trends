import type { UserState } from '@grasdouble/trends_core';
import { createUserState, exportUserState, importUserState, UserStateImportError } from '@grasdouble/trends_core';

export type UserStateChange = (state: UserState) => UserState;

export type UserStateProblem =
  /** What is stored cannot be read. It is left untouched, and changes stay in memory, until it is overwritten. */
  | { kind: 'unreadable'; reason: string; raw: string }
  /** The latest changes could not be written and only live in memory. */
  | { kind: 'not-saved' };

export type UserStateSnapshot = {
  userState: UserState;
  /** True until something has been stored: the user has not been through setup. */
  isNew: boolean;
  problem: UserStateProblem | null;
};

export type UserStateStore = {
  getSnapshot: () => UserStateSnapshot;
  subscribe: (listener: () => void) => () => void;
  /** Applies a change on top of the latest stored state, so that other tabs are not overwritten. */
  update: (change: UserStateChange) => void;
  /** Replaces everything, including an unreadable stored state. */
  replace: (userState: UserState) => void;
  /** Overwrites an unreadable stored state with a new one holding the changes made since. */
  discardUnreadable: () => void;
  /** Reads the stored state again and retries to write pending changes. */
  sync: () => void;
};

type Stored =
  | { kind: 'state'; userState: UserState }
  | { kind: 'empty' }
  | { kind: 'unavailable' }
  | { kind: 'unreadable'; reason: string; raw: string };

/** @param getStorage a function because merely accessing `localStorage` throws when the browser blocks it */
export function createUserStateStore(getStorage: () => Storage, key: string): UserStateStore {
  const listeners = new Set<() => void>();
  /** Changes not written yet, replayed on top of whatever is stored. */
  let pending: UserStateChange[] = [];
  let snapshot = synchronize(false);

  function read(): Stored {
    let raw: string | null;
    try {
      raw = getStorage().getItem(key);
    } catch {
      return { kind: 'unavailable' };
    }
    if (raw === null) return { kind: 'empty' };
    try {
      return { kind: 'state', userState: importUserState(raw) };
    } catch (error) {
      if (error instanceof UserStateImportError) return { kind: 'unreadable', reason: error.message, raw };
      throw error;
    }
  }

  function write(userState: UserState): boolean {
    try {
      getStorage().setItem(key, exportUserState(userState));
      return true;
    } catch {
      return false;
    }
  }

  function synchronize(overwriteUnreadable: boolean): UserStateSnapshot {
    const stored = read();
    const base = stored.kind === 'state' ? stored.userState : createUserState();
    const userState = pending.reduce((state, change) => change(state), base);

    if (stored.kind === 'unreadable' && !overwriteUnreadable) {
      return { userState, isNew: false, problem: { kind: 'unreadable', reason: stored.reason, raw: stored.raw } };
    }
    const hasChanges = pending.length > 0 || stored.kind === 'unreadable';
    if (!hasChanges) return { userState, isNew: stored.kind !== 'state', problem: null };
    if (stored.kind === 'unavailable' || !write(userState)) {
      return { userState, isNew: false, problem: { kind: 'not-saved' } };
    }
    pending = [];
    return { userState, isNew: false, problem: null };
  }

  function refresh(overwriteUnreadable = false) {
    snapshot = synchronize(overwriteUnreadable);
    for (const listener of listeners) listener();
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    update(change) {
      pending.push(change);
      refresh();
    },
    replace(userState) {
      pending = [() => userState];
      refresh(true);
    },
    discardUnreadable: () => refresh(true),
    sync: () => refresh(),
  };
}
