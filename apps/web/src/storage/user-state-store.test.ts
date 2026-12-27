import { describe, expect, it } from 'vitest';

import type { Repository } from '@grasdouble/trends_core';
import { createUserState, exportUserState, saveRepository } from '@grasdouble/trends_core';

import type { UserStateChange } from './user-state-store.ts';
import { createUserStateStore } from './user-state-store.ts';

const KEY = 'state';

class FakeStorage implements Storage {
  readonly items = new Map<string, string>();
  isFull = false;

  get length() {
    return this.items.size;
  }
  clear() {
    this.items.clear();
  }
  getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  key(index: number) {
    return [...this.items.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.items.delete(key);
  }
  setItem(key: string, value: string) {
    if (this.isFull) throw new DOMException('full', 'QuotaExceededError');
    this.items.set(key, value);
  }
}

function repository(id: number): Repository {
  return {
    id,
    fullName: `owner/repository-${id}`,
    url: `https://github.com/owner/repository-${id}`,
    description: null,
    language: 'Rust',
    topics: ['cli'],
    stars: 1_000,
  };
}

const save =
  (id: number): UserStateChange =>
  (state) =>
    saveRepository(state, repository(id));

function setUp(stored?: string) {
  const storage = new FakeStorage();
  if (stored !== undefined) storage.items.set(KEY, stored);
  const open = () => createUserStateStore(() => storage, KEY);
  return { storage, open, store: open() };
}

const savedIds = (store: ReturnType<typeof createUserStateStore>) =>
  store.getSnapshot().userState.saved.map(({ id }) => id);

describe('user state store', () => {
  it('is new until something is stored, then survives a reload', () => {
    const { store, open } = setUp();
    expect(store.getSnapshot()).toEqual({ userState: createUserState(), isNew: true, problem: null });

    store.update(save(1));

    expect(savedIds(open())).toEqual([1]);
    expect(open().getSnapshot().isNew).toBe(false);
  });

  it('merges the changes of several tabs', () => {
    const { store: first, open } = setUp();
    const second = open();

    first.update(save(1));
    second.update(save(2));
    first.sync();

    expect(savedIds(first)).toEqual([2, 1]);
    expect(savedIds(open())).toEqual([2, 1]);
  });

  it.each(['{"version":1,', '{"version":99}', ''])('never overwrites unreadable data by itself: %j', (raw) => {
    const { store, storage, open } = setUp(raw);
    expect(store.getSnapshot()).toMatchObject({ isNew: false, problem: { kind: 'unreadable', raw } });

    store.update(save(1));
    expect(savedIds(store)).toEqual([1]);
    expect(storage.items.get(KEY)).toBe(raw);

    store.discardUnreadable();
    expect(store.getSnapshot().problem).toBeNull();
    expect(savedIds(open())).toEqual([1]);
  });

  it('keeps changes in memory while they cannot be written, and writes them all once possible', () => {
    const { store, storage, open } = setUp();
    store.update(save(1));
    const before = storage.items.get(KEY);
    storage.isFull = true;

    store.update(save(2));
    store.update(save(3));
    expect(store.getSnapshot().problem).toEqual({ kind: 'not-saved' });
    expect(savedIds(store)).toEqual([3, 2, 1]);
    expect(storage.items.get(KEY)).toBe(before);

    storage.isFull = false;
    store.sync();
    expect(store.getSnapshot().problem).toBeNull();
    expect(savedIds(open())).toEqual([3, 2, 1]);
  });

  it('works in memory when the browser blocks storage', () => {
    const store = createUserStateStore(() => {
      throw new DOMException('blocked', 'SecurityError');
    }, KEY);
    expect(store.getSnapshot()).toMatchObject({ isNew: true, problem: null });

    store.update(save(1));

    expect(savedIds(store)).toEqual([1]);
    expect(store.getSnapshot()).toMatchObject({ isNew: false, problem: { kind: 'not-saved' } });
  });

  it('restores an exported state in another browser, replacing what was there', () => {
    const { store: source } = setUp();
    source.update(save(1));
    source.update((state) => ({ ...state, profile: { ...state.profile, defaultWindow: '14d' } }));
    const exported = source.getSnapshot().userState;

    const { store: target, open } = setUp('corrupt');
    target.update(save(2));
    target.replace(exported);

    expect(target.getSnapshot().problem).toBeNull();
    expect(open().getSnapshot().userState).toEqual(exported);
    expect(exportUserState(open().getSnapshot().userState)).toBe(exportUserState(exported));
  });
});
