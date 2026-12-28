import { describe, expect, it } from 'vitest';

import type { ActivitySignals } from './flag.ts';
import { computeFlag } from './flag.ts';

/** 2,000 stars, exactly on every threshold: nothing is below. */
const atThresholds: ActivitySignals = {
  stars: 2_000,
  forks: 20,
  contributions: 10,
  watchers: 1,
  createdAt: '2026-12-31T00:00:00Z',
  ownerCreatedAt: '2026-12-01T00:00:00Z',
};
const fewForks = { forks: 19 };
const fewContributions = { contributions: 9 };
const fewWatchers = { watchers: 0 };
const newOwner = { ownerCreatedAt: '2026-12-01T00:00:01Z' };

const flag = (...changes: Partial<ActivitySignals>[]) =>
  computeFlag(changes.reduce<ActivitySignals>((signals, change) => ({ ...signals, ...change }), atThresholds));

describe('computeFlag', () => {
  it.each([
    ['every signal exactly at its threshold', []],
    ['few forks alone', [fewForks]],
    ['few contributions alone', [fewContributions]],
    ['few watchers alone', [fewWatchers]],
    ['a new owner alone', [newOwner]],
    ['few contributions and a new owner, with enough forks', [fewContributions, newOwner]],
    ['few watchers and a new owner, with enough forks', [fewWatchers, newOwner]],
    ['no star at all', [{ stars: 0, forks: 0, contributions: 0, watchers: 0 }]],
  ])('does not flag %s', (_, changes) => {
    expect(flag(...changes)).toBeUndefined();
  });

  it.each([
    ['few-contributions', fewContributions],
    ['few-watchers', fewWatchers],
    ['new-owner', newOwner],
  ])('is Caution with few forks and only %s', (reason, change) => {
    expect(flag(fewForks, change)).toEqual({ level: 'caution', reasons: ['few-forks', reason] });
  });

  it('is Caution with enough forks but few contributions and few watchers', () => {
    expect(flag(fewContributions, fewWatchers)).toEqual({
      level: 'caution',
      reasons: ['few-contributions', 'few-watchers'],
    });
  });

  it.each([
    [
      ['few-contributions', 'few-watchers'],
      [fewContributions, fewWatchers],
    ],
    [
      ['few-contributions', 'new-owner'],
      [fewContributions, newOwner],
    ],
    [
      ['few-watchers', 'new-owner'],
      [fewWatchers, newOwner],
    ],
    [
      ['few-contributions', 'few-watchers', 'new-owner'],
      [fewContributions, fewWatchers, newOwner],
    ],
  ])('is Suspect with few forks and %j', (reasons, changes) => {
    expect(flag(fewForks, ...changes)).toEqual({ level: 'suspect', reasons: ['few-forks', ...reasons] });
  });

  it('ignores contributions when issues are disabled', () => {
    const issuesDisabled = { contributions: null };
    expect(flag(fewForks, fewWatchers, issuesDisabled)?.level).toBe('caution');
    expect(flag(fewWatchers, issuesDisabled)).toBeUndefined();
  });

  it('ignores the age of an organization and of an account younger than the repository', () => {
    expect(flag(fewForks, { ownerCreatedAt: null })).toBeUndefined();
    expect(flag(fewForks, { ownerCreatedAt: '2027-01-01T00:00:00Z' })).toBeUndefined();
  });
});
