import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Flag, RepositoryCriteria, TrendingRepository } from '@grasdouble/trends_core';
import { createUserState, dismissRepository, saveRepository } from '@grasdouble/trends_core';

import { App } from './App.tsx';
import { userStateStore } from './storage/storage.ts';
import { availableDays, dayButton, openCalendar, pickDay, stubPopovers } from './ui/calendar-fixtures.ts';

const SUSPECT: Flag = { level: 'suspect', reasons: ['few-forks', 'few-contributions', 'few-watchers'] };
const CAUTION: Flag = { level: 'caution', reasons: ['few-forks', 'new-owner'] };
const repository = (id: number, name: string, flag?: Flag): TrendingRepository => ({
  id,
  fullName: `owner/${name}`,
  url: `https://github.com/owner/${name}`,
  description: null,
  language: null,
  topics: [],
  stars: 1_000,
  trends: { '7d': { gain: 100, score: 10 - id } },
  ...(flag && { flag }),
});

let published: TrendingRepository[];
/** Holds back the response of `trends.json`. */
let dataGate: Promise<void>;
let generatedAt: string;
let isPartial: true | undefined;
/** Responses of the files under `data/days/`; the others do not exist. */
let history: Record<string, () => Response>;
let requests: string[];
let unmount: () => void;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal('scrollTo', vi.fn());
  dataGate = Promise.resolve();
  generatedAt = '2026-12-27T03:00:00.000Z';
  isPartial = undefined;
  requests = [];
  history = {};
  vi.stubGlobal('fetch', async (url: string) => {
    requests.push(url);
    const dayFile = url.split('data/days/')[1];
    if (dayFile) return history[dayFile]?.() ?? new Response('', { status: 404 });
    await dataGate;
    return Response.json({ generatedAt, isPartial, repositories: published });
  });
  localStorage.clear();
  userStateStore.replace(createUserState());
});

afterEach(() => {
  unmount();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Runs an action and everything it triggers, responses included. */
const settle = (action: () => void) =>
  act(() => {
    action();
    return Promise.resolve();
  });

async function open(hash: string) {
  window.location.hash = hash;
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  unmount = () => {
    act(() => root.unmount());
    container.remove();
  };
  await settle(() => root.render(<App />));
}

const names = () => [...document.querySelectorAll('article h2 a')].map((link) => link.textContent?.split(' ')[0]);

async function chooseWindow(label: string) {
  const input = [...document.querySelectorAll('label')]
    .find((element) => element.textContent === label)
    ?.querySelector('input');
  if (!input) throw new Error(`No window "${label}"`);
  await settle(() => input.click());
}

async function click(name: string) {
  const button = [...document.querySelectorAll('button')].find(
    (element) => (element.getAttribute('aria-label') ?? element.textContent) === name
  );
  if (!button) throw new Error(`No button "${name}"`);
  await settle(() => button.click());
}

describe('default view', () => {
  const selectedTab = () => document.querySelector('[role="tab"][aria-selected="true"]')?.textContent;
  const setTastes = (tastes: RepositoryCriteria) =>
    act(() => userStateStore.update((state) => ({ ...state, profile: { ...state.profile, tastes } })));

  beforeEach(() => {
    published = [{ ...repository(1, 'rust'), language: 'Rust', topics: ['cli'] }, repository(2, 'other')];
  });

  it.each([
    ['language', { languages: ['Rust'], topics: [] }],
    ['topic', { languages: [], topics: ['cli'] }],
  ])('is For you with a preferred %s, and All without tastes', async (_, tastes) => {
    setTastes(tastes);
    await open('#/');
    expect(selectedTab()).toBe('For you');
    expect(names()).toEqual(['owner/rust']);

    setTastes({ languages: [], topics: [] });
    expect(selectedTab()).toBe('All');
    expect(names()).toEqual(['owner/rust', 'owner/other']);
  });

  it('gives way to an explicit All', async () => {
    setTastes({ languages: ['Rust'], topics: [] });
    await open('#/all');
    expect(selectedTab()).toBe('All');
  });

  it('gives way to an explicit For you, which offers to pick tastes', async () => {
    await open('#/for-you');
    expect(selectedTab()).toBe('For you');
    expect(names()).toEqual([]);
    const link = [...document.querySelectorAll('a')].find(({ textContent }) => textContent === 'Choose my tastes');
    expect(link?.getAttribute('href')).toBe('#/settings');
  });
});

it('keeps the install hint dismissed at the next launch', async () => {
  const hint = () => document.querySelector('[aria-label="Install Trends"]');
  published = [repository(1, 'plain')];
  await open('#/');
  expect(hint()?.textContent).toContain('its own storage');
  await click('Dismiss the install hint');
  expect(hint()).toBeNull();

  unmount();
  await open('#/');
  expect(names()).toEqual(['owner/plain']);
  expect(hint()).toBeNull();
});

it('hides Suspect repositories until asked, and explains both levels', async () => {
  published = [repository(1, 'suspect', SUSPECT), repository(2, 'caution', CAUTION), repository(3, 'plain')];
  await open('#/all');
  expect(names()).toEqual(['owner/caution', 'owner/plain']);
  expect(document.body.textContent).toContain('2 repositories, 1 Suspect hidden');
  expect(document.querySelector('article')?.textContent).toContain('Few forks for this number of stars');

  await click('Show only Suspect');
  expect(names()).toEqual(['owner/suspect']);
  expect(document.body.textContent).toContain('1 Suspect repository shown');
  await click('Back to all');
  expect(names()).toEqual(['owner/caution', 'owner/plain']);
});

it('offers to show only the Suspect repositories when a view has nothing else', async () => {
  published = [repository(1, 'suspect', SUSPECT)];
  await open('#/all');
  expect(document.body.textContent).toContain('Only Suspect repositories in this window');
  await click('Show only Suspect');
  expect(names()).toEqual(['owner/suspect']);
});

it('keeps a way out when the Suspect-only mode has nothing in the new window', async () => {
  published = [repository(1, 'suspect', SUSPECT), repository(2, 'plain')];
  await open('#/all');
  await click('Show only Suspect');
  expect(names()).toEqual(['owner/suspect']);

  await chooseWindow('14 days');
  expect(names()).toEqual([]);
  expect(document.body.textContent).toContain('No Suspect repository in this window');
  await click('Back to all');
  await chooseWindow('7 days');
  expect(names()).toEqual(['owner/plain']);
});

describe('refresh', () => {
  const dataRequests = () => requests.filter((url) => url.endsWith('data/trends.json'));

  beforeEach(async () => {
    published = [repository(1, 'before')];
    await open('#/all');
  });

  it.each([
    ['offline', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['the server fails', () => Promise.resolve(new Response('', { status: 503 }))],
    ['the file is missing', () => Promise.resolve(new Response('', { status: 404 }))],
  ])('keeps the list and says so when %s', async (_, respond) => {
    vi.stubGlobal('fetch', respond);
    await click('Refresh');
    expect(names()).toEqual(['owner/before']);
    expect(document.body.textContent).toContain('The data could not be refreshed');
  });

  it('gives up on a request that hangs', async () => {
    const timeout = new AbortController();
    vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(timeout.signal);
    vi.stubGlobal(
      'fetch',
      (_: string, { signal }: RequestInit) =>
        new Promise((_resolve, reject) => signal?.addEventListener('abort', () => reject(new Error('Timeout'))))
    );
    await click('Refresh');
    expect(document.body.textContent).toContain('Refreshing…');
    await settle(() => timeout.abort());
    expect(names()).toEqual(['owner/before']);
    expect(document.body.textContent).toContain('The data could not be refreshed');
    expect(document.body.textContent).not.toContain('Refreshing…');
  });

  it('shows newer data', async () => {
    published = [repository(2, 'after')];
    generatedAt = '2026-12-28T03:00:00.000Z';
    await click('Refresh');
    expect(names()).toEqual(['owner/after']);
    expect(document.querySelector('time')?.dateTime).toBe(generatedAt);
    expect(document.body.textContent).toContain('Newer data loaded');
  });

  it.each([
    ['the same', '2026-12-27T03:00:00.000Z'],
    ['older', '2026-12-26T03:00:00.000Z'],
  ])('keeps the list and says that there is nothing newer when the data is %s', async (_, date) => {
    published = [repository(2, 'other')];
    generatedAt = date;
    await click('Refresh');
    expect(names()).toEqual(['owner/before']);
    expect(document.body.textContent).toContain('No newer data yet');
  });

  it('keeps the list while refreshing and ignores further clicks', async () => {
    let releaseData!: () => void;
    dataGate = new Promise((resolve) => (releaseData = resolve));
    await click('Refresh');
    await click('Refreshing…');
    expect(names()).toEqual(['owner/before']);
    expect(dataRequests()).toHaveLength(2);
    await settle(releaseData);
    await click('Refresh');
    expect(dataRequests()).toHaveLength(3);
  });
});

describe.each([
  ['saved', saveRepository],
  ['dismissed', dismissRepository],
])('figures of a %s repository', (route, keep) => {
  const card = () => document.querySelector('article')?.textContent;
  const NOTE = 'No longer in the collected data';

  beforeEach(() => {
    userStateStore.update((state) => keep(state, { ...repository(1, 'kept'), stars: 123 }));
  });

  it('are the current ones, once the data is loaded', async () => {
    published = [{ ...repository(1, 'kept'), stars: 456 }];
    let releaseData!: () => void;
    dataGate = new Promise((resolve) => (releaseData = resolve));
    await open(`#/${route}`);
    expect(card()).not.toContain('Total stars');
    expect(card()).not.toContain(NOTE);

    await settle(releaseData);
    expect(card()).toContain('Total stars456');
    expect(card()).not.toContain(NOTE);
  });

  it('are hidden when it is not in the data', async () => {
    published = [repository(2, 'other')];
    await open(`#/${route}`);
    expect(card()).not.toContain('Total stars');
    expect(card()).not.toContain('123');
    expect(card()).toContain(NOTE);
  });
});

describe('past days', () => {
  const PAST = '2026-12-25';
  const OLDEST = '2026-12-22';
  const dayRequests = () => requests.flatMap((url) => url.split('data/days/')[1] ?? []);
  const publishDays = (...days: string[]) => (history['index.json'] = () => Response.json({ days }));
  const publishDay = (day: string, ...repositories: TrendingRepository[]) =>
    (history[`${day}.json`] = () => Response.json({ generatedAt: `${day}T09:00:00.000Z`, repositories }));
  beforeEach(() => {
    stubPopovers();
    published = [repository(1, 'latest'), repository(2, 'both')];
    publishDays('2026-12-27', PAST, OLDEST);
    publishDay(PAST, repository(2, 'both'), repository(3, 'past'), repository(4, 'suspect', SUSPECT));
    publishDay(OLDEST, repository(5, 'oldest'));
  });

  it('shows a day once picked, and only downloads the days on display and those before them', async () => {
    await open('#/all');
    await openCalendar();
    expect(availableDays()).toEqual([22, 25, 27]);
    expect(names()).toEqual(['owner/latest', 'owner/both']);
    expect(dayRequests()).toEqual(['index.json', `${PAST}.json`]);

    await pickDay(PAST);
    expect(names()).toEqual(['owner/both', 'owner/past']);
    expect(document.body.textContent).toContain('Past day: Dec 25, 2026');
    expect(window.location.hash).toBe(`#/all?window=7d&day=${PAST}`);
    expect(document.body.textContent).toContain('2 repositories, 1 Suspect hidden');
    expect(new Set(dayRequests())).toEqual(new Set(['index.json', `${PAST}.json`, `${OLDEST}.json`]));

    await click('Back to latest');
    expect(names()).toEqual(['owner/latest', 'owner/both']);
    expect(document.body.textContent).not.toContain('Past day');

    await pickDay(PAST);
    await pickDay('2026-12-27');
    expect(names()).toEqual(['owner/latest', 'owner/both']);
    expect(window.location.hash).toBe('#/all?window=7d');
  });

  it('steps from one available day to the next, and stops at both ends', async () => {
    await open('#/all');
    await click('Next day');
    expect(dayButton()?.textContent).toBe('Latest (Dec 27)');
    await click('Previous day');
    expect(dayButton()?.textContent).toBe('Dec 25, 2026');
    await click('Previous day');
    await click('Previous day');
    expect(names()).toEqual(['owner/oldest']);
    await click('Next day');
    await click('Next day');
    expect(names()).toEqual(['owner/latest', 'owner/both']);
  });

  it('applies the current tastes, exclusions and dismissed repositories', async () => {
    publishDay(
      PAST,
      { ...repository(2, 'rust'), language: 'Rust' },
      { ...repository(3, 'excluded'), language: 'Rust', topics: ['crypto'] },
      { ...repository(4, 'dismissed'), language: 'Rust' },
      repository(5, 'other')
    );
    userStateStore.update((state) => ({
      ...dismissRepository(state, repository(4, 'dismissed')),
      profile: {
        ...state.profile,
        tastes: { languages: ['Rust'], topics: [] },
        exclusions: { languages: [], topics: ['crypto'] },
      },
    }));
    await open('#/');
    await pickDay(PAST);
    expect(names()).toEqual(['owner/rust']);
  });

  it('saves and dismisses repositories, in the latest data or not', async () => {
    await open('#/all');
    await pickDay(PAST);
    await click('Save owner/past');
    await click('Dismiss owner/both');
    const { saved, dismissed } = userStateStore.getSnapshot().userState;
    expect(saved.map(({ id }) => id)).toEqual([3]);
    expect(dismissed.map(({ id }) => id)).toEqual([2]);
    expect(names()).toEqual(['owner/past']);
  });

  it.each([
    ['missing', () => new Response('', { status: 404 }), 'This day is not available'],
    ['failing', () => new Response('', { status: 503 }), 'This day could not be loaded'],
  ])('explains a %s day, which can be retried or left', async (_, respond, message) => {
    history[`${PAST}.json`] = respond;
    await open('#/all');
    await pickDay(PAST);
    expect(document.body.textContent).toContain(message);
    expect(names()).toEqual([]);

    publishDay(PAST, repository(3, 'past'));
    await click('Try again');
    expect(names()).toEqual(['owner/past']);
    await click('Back to latest');
    expect(names()).toEqual(['owner/latest', 'owner/both']);
  });

  it('ignores a day that arrives after another one was picked', async () => {
    let release!: (response: Response) => void;
    const answer = fetch;
    vi.stubGlobal('fetch', (url: string) =>
      url.endsWith(`${PAST}.json`) ? new Promise((resolve) => (release = resolve)) : answer(url)
    );
    await open('#/all');
    await pickDay(PAST);
    await pickDay(OLDEST);
    await settle(() => release(Response.json({ generatedAt, repositories: [repository(3, 'past')] })));
    expect(names()).toEqual(['owner/oldest']);
  });

  it('updates the available days on refresh, and keeps it when that fails', async () => {
    await open('#/all');
    generatedAt = '2026-12-28T03:00:00.000Z';
    publishDays('2026-12-28', '2026-12-27', PAST);
    await click('Refresh');
    await openCalendar();
    expect(availableDays()).toEqual([25, 27, 28]);

    delete history['index.json'];
    await click('Refresh');
    expect(availableDays()).toEqual([25, 27, 28]);
  });

  it('has no day to choose without history', async () => {
    history = {};
    await open('#/all');
    expect(dayButton()).toBeNull();
    expect(names()).toEqual(['owner/latest', 'owner/both']);
  });
});

describe('partial data', () => {
  const LAST = '2026-12-26';
  const NOTE = 'No longer in the collected data';
  const card = () => document.querySelector('article')?.textContent;
  const rankMarks = () => document.querySelectorAll('article h2 [title*="Dec"]').length;
  const complete = (...repositories: TrendingRepository[]) =>
    Response.json({ generatedAt: `${LAST}T09:17:00.000Z`, repositories });

  afterEach(() => void vi.useRealTimers());
  beforeEach(() => {
    // Not old enough to be stale.
    vi.useFakeTimers({ now: Date.parse('2026-12-27T10:00:00Z'), toFake: ['Date'] });
    isPartial = true;
    published = [repository(1, 'usual')];
    history['index.json'] = () => Response.json({ days: [LAST] });
    history[`${LAST}.json`] = () => complete(repository(1, 'usual'), { ...repository(2, 'swept'), stars: 1_500 });
  });

  it('only lists what it holds, without rank changes, until the complete data of the same time replaces it', async () => {
    await open('#/all');
    expect(names()).toEqual(['owner/usual']);
    expect(rankMarks()).toBe(0);
    expect(document.body.textContent).toContain('This list is not complete yet');

    isPartial = undefined;
    published = [repository(1, 'usual'), repository(2, 'swept')];
    await click('Refresh');
    expect(names()).toEqual(['owner/usual', 'owner/swept']);
    expect(rankMarks()).toBe(2);
    expect(document.body.textContent).not.toContain('This list is not complete yet');

    // An outdated cache.
    isPartial = true;
    published = [repository(1, 'usual')];
    await click('Refresh');
    expect(names()).toEqual(['owner/usual', 'owner/swept']);
  });

  it.each([
    ['saved', saveRepository],
    ['dismissed', dismissRepository],
  ])('keeps the last complete figures of a %s repository that it lacks', async (route, keep) => {
    userStateStore.update((state) => keep(state, repository(2, 'swept')));
    let release!: (response: Response) => void;
    history[`${LAST}.json`] = () => new Promise<Response>((resolve) => (release = resolve)) as unknown as Response;
    await open(`#/${route}`);
    // Nothing tells yet that it left.
    expect(card()).not.toContain(NOTE);
    await settle(() => release(complete(repository(2, 'swept'))));
    expect(card()).toContain('Total stars');
    expect(card()).not.toContain(NOTE);
  });

  it('tells that a repository left when the last complete data lacks it too, and nothing without that data', async () => {
    userStateStore.update((state) => saveRepository(state, repository(3, 'gone')));
    await open('#/saved');
    expect(card()).toContain(NOTE);
    unmount();

    history[`${LAST}.json`] = () => new Response('', { status: 503 });
    await open('#/saved');
    expect(card()).toContain('owner/gone');
    expect(card()).not.toContain(NOTE);
  });
});
