import { describe, expect, it } from 'vitest';

import type { Repository } from './repository.ts';
import { trendingRepository } from './fixtures.ts';
import {
  createUserState,
  dismissRepository,
  exportUserState,
  importUserState,
  restoreRepository,
  saveRepository,
  unsaveRepository,
  UserStateImportError,
} from './user-state.ts';

const snapshot: Repository = {
  id: 1,
  fullName: 'owner/name',
  url: 'https://github.com/owner/name',
  description: null,
  language: null,
  topics: ['cli'],
  stars: 0,
};

describe('saved and dismissed repositories', () => {
  it('keeps a snapshot without trends, most recent first', () => {
    let state = saveRepository(createUserState(), { ...snapshot, trends: {} } as Repository);
    state = saveRepository(state, { ...snapshot, id: 2 });
    expect(state.saved).toEqual([{ ...snapshot, id: 2 }, snapshot]);
  });

  it('leaves out what only the current data tells', () => {
    const current = {
      ...snapshot,
      trends: {},
      dailyStars: [1, 2, 3],
      createdOn: '2026-01-01',
      pushedOn: '2026-12-27',
      license: 'MIT',
      website: 'https://example.com',
    };
    expect(saveRepository(createUserState(), current).saved).toEqual([snapshot]);
    expect(dismissRepository(createUserState(), current).dismissed).toEqual([snapshot]);
  });

  it('keeps the flag of a snapshot', () => {
    const flagged: Repository = { ...snapshot, flag: { level: 'caution', reasons: ['few-forks', 'new-owner'] } };
    expect(saveRepository(createUserState(), flagged).saved).toEqual([flagged]);
    expect(dismissRepository(createUserState(), flagged).dismissed).toEqual([flagged]);
  });

  it('refreshes the snapshot of a renamed repository instead of duplicating it', () => {
    const renamed = { ...snapshot, fullName: 'owner/renamed' };
    expect(dismissRepository(dismissRepository(createUserState(), snapshot), renamed).dismissed).toEqual([renamed]);
  });

  it('never overwrites what was stored when the repository was saved', () => {
    const state = saveRepository(createUserState(), snapshot, '2026-12-01');
    const again = saveRepository(state, { ...snapshot, stars: 500 }, '2026-12-30');
    expect(again.saved).toEqual([{ ...snapshot, savedOn: '2026-12-01' }]);
  });

  it('removes entries by id from their own list only', () => {
    const state = dismissRepository(saveRepository(createUserState(), snapshot), snapshot);
    expect(unsaveRepository(state, 1)).toMatchObject({ saved: [], dismissed: [snapshot] });
    expect(restoreRepository(state, 1)).toMatchObject({ saved: [snapshot], dismissed: [] });
  });
});

describe('importUserState', () => {
  const state = {
    profile: {
      tastes: { languages: ['Rust'], topics: ['cli'] },
      exclusions: { languages: [], topics: ['crypto'] },
      defaultWindow: '30d' as const,
    },
    saved: [snapshot],
    dismissed: [{ ...snapshot, id: 2, description: '', language: 'Rust' }],
  };
  const file = { version: 1, ...state };

  it('restores an exported state', () => {
    expect(importUserState(exportUserState(state))).toEqual(state);
    expect(importUserState(exportUserState(createUserState()))).toEqual(createUserState());
  });

  it('restores flags, and leaves out the missing ones', () => {
    const flagged: Repository = {
      ...snapshot,
      id: 3,
      flag: { level: 'suspect', reasons: ['few-forks', 'few-contributions', 'few-watchers'] },
    };
    const imported = importUserState(exportUserState({ ...state, saved: [flagged, snapshot], dismissed: [flagged] }));
    expect(imported.saved).toStrictEqual([flagged, snapshot]);
    expect(imported.dismissed).toStrictEqual([flagged]);
  });

  it('restores the date of a save, and leaves it out when it is missing', () => {
    const dated = { ...snapshot, id: 3, savedOn: '2026-12-30' };
    expect(importUserState(exportUserState({ ...state, saved: [dated, snapshot] })).saved).toStrictEqual([
      dated,
      snapshot,
    ]);
  });

  it('drops unknown fields', () => {
    const trending = trendingRepository({ id: 1 });
    const imported = importUserState(JSON.stringify({ ...file, saved: [trending], extra: true }));
    expect(imported).not.toHaveProperty('extra');
    expect(imported.saved[0]).not.toHaveProperty('trends');
  });

  it.each([
    ['an array root', []],
    ['a null root', null],
    ['a missing version', state],
    ['another version', { ...file, version: 2 }],
    ['a missing profile', { ...file, profile: undefined }],
    ['an unknown window', { ...file, profile: { ...state.profile, defaultWindow: '1y' } }],
    ['missing exclusions', { ...file, profile: { ...state.profile, exclusions: undefined } }],
    ['a non-string taste', { ...file, profile: { ...state.profile, tastes: { languages: [1], topics: [] } } }],
    ['a missing list', { ...file, saved: undefined }],
    ['a list of ids', { ...file, dismissed: [1] }],
    ['a string id', { ...file, saved: [{ ...snapshot, id: '1' }] }],
    ['negative stars', { ...file, saved: [{ ...snapshot, stars: -1 }] }],
    ['a missing description', { ...file, saved: [{ ...snapshot, description: undefined }] }],
    ['a script url', { ...file, saved: [{ ...snapshot, url: 'javascript:alert(1)' }] }],
    ['a lookalike host', { ...file, saved: [{ ...snapshot, url: 'https://github.com.evil.test/owner/name' }] }],
    ['duplicate ids', { ...file, saved: [snapshot, snapshot] }],
    ['a date-time as the date of a save', { ...file, saved: [{ ...snapshot, savedOn: '2026-12-30T10:00:00Z' }] }],
    ['a save on a day that does not exist', { ...file, saved: [{ ...snapshot, savedOn: '2026-02-30' }] }],
    ['a null flag', { ...file, saved: [{ ...snapshot, flag: null }] }],
    ['an unknown flag level', { ...file, saved: [{ ...snapshot, flag: { level: 'other', reasons: [] } }] }],
    ['a flag without reasons', { ...file, saved: [{ ...snapshot, flag: { level: 'suspect' } }] }],
    ['an unknown reason', { ...file, saved: [{ ...snapshot, flag: { level: 'suspect', reasons: ['other'] } }] }],
  ])('rejects %s', (_, content) => {
    expect(() => importUserState(JSON.stringify(content))).toThrow(UserStateImportError);
  });

  it('rejects invalid JSON and says where a file is malformed', () => {
    expect(() => importUserState('{')).toThrow(UserStateImportError);
    const malformed = { ...file, saved: [snapshot, { ...snapshot, id: 0 }] };
    expect(() => importUserState(JSON.stringify(malformed))).toThrow('saved[1].id');
  });
});
