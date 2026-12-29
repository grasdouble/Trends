import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Flag, RepositoryCriteria, TrendingRepository } from '@grasdouble/trends_core';
import { createUserState, dismissRepository, saveRepository } from '@grasdouble/trends_core';

import { App } from './App.tsx';
import { userStateStore } from './storage/storage.ts';

const SUSPECT: Flag = { level: 'suspect', reasons: ['few-forks', 'few-contributions', 'few-watchers'] };
const CAUTION: Flag = { level: 'caution', reasons: ['few-forks', 'new-owner'] };
const README_HTML =
  '<div id="readme" data-path="README.md"><article><a href="https://example.com/">Get it</a></article></div>';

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
/** Responses of the files under `data/days/`; the others do not exist. */
let history: Record<string, () => Response>;
let requests: string[];
let unmount: () => void;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal('scrollTo', vi.fn());
  // Not implemented by jsdom.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  dataGate = Promise.resolve();
  generatedAt = '2026-12-27T03:00:00.000Z';
  requests = [];
  history = {};
  vi.stubGlobal('fetch', async (url: string) => {
    requests.push(url);
    const dayFile = url.split('data/days/')[1];
    if (dayFile) return history[dayFile]?.() ?? new Response('', { status: 404 });
    if (!url.endsWith('data/trends.json')) return new Response(README_HTML);
    await dataGate;
    return Response.json({ generatedAt, repositories: published });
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
const dialog = () => document.querySelector('dialog');
const readmeRequests = () => requests.filter((url) => url.includes('api.github.com'));

const hasReadmeButton = () => document.querySelector('button[aria-label^="README of"]') !== null;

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

it('never requests the README of a Suspect repository', async () => {
  published = [repository(1, 'suspect', SUSPECT)];
  await open('#/all');
  await click('Show only Suspect');
  await click('README of owner/suspect');
  expect(dialog()?.textContent).toContain('Suspect: unusual activity compared to stars');
  expect([...(dialog()?.querySelectorAll('a') ?? [])].map(({ href }) => href)).toEqual([
    'https://github.com/owner/suspect',
  ]);
  expect(readmeRequests()).toEqual([]);
});

describe.each([
  ['saved', saveRepository],
  ['dismissed', dismissRepository],
])('README of a %s repository', (route, keep) => {
  const keepSnapshot = (flag?: Flag) => userStateStore.update((state) => keep(state, repository(1, 'kept', flag)));
  const card = () => document.querySelector('article');

  it('is offered once the current data has the repository, and blocked when it became Suspect', async () => {
    keepSnapshot();
    published = [repository(1, 'kept', SUSPECT)];
    let releaseData!: () => void;
    dataGate = new Promise((resolve) => (releaseData = resolve));
    await open(`#/${route}`);
    expect(hasReadmeButton()).toBe(false);

    await settle(releaseData);
    expect(card()?.textContent).toContain('Suspect');
    await click('README of owner/kept');
    expect(dialog()?.textContent).toContain('Its README is not shown in Trends');
    expect(readmeRequests()).toEqual([]);
  });

  it('is requested for a repository of the current data', async () => {
    // A name of its own: READMEs are cached across tests.
    const current = repository(1, `current-${route}`);
    userStateStore.update((state) => keep(state, current));
    published = [current];
    await open(`#/${route}`);
    await click(`README of ${current.fullName}`);
    expect(readmeRequests()).toEqual([`https://api.github.com/repos/${current.fullName}/readme`]);
  });

  it.each([
    ['without flag', undefined],
    ['with a flag', SUSPECT],
  ])('is not offered for a snapshot %s that is not in the data', async (_, flag) => {
    keepSnapshot(flag);
    published = [repository(2, 'other')];
    await open(`#/${route}`);
    expect(hasReadmeButton()).toBe(false);
    expect(card()?.querySelector('h2 a')?.getAttribute('href')).toBe('https://github.com/owner/kept');
    expect(card()?.textContent?.includes('Suspect')).toBe(flag !== undefined);
    expect(readmeRequests()).toEqual([]);
  });

  it('is not offered when the data could not be loaded', async () => {
    keepSnapshot();
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
    await open(`#/${route}`);
    expect(card()).not.toBeNull();
    expect(hasReadmeButton()).toBe(false);
  });
});

it('takes the README away from an open panel when newer data leaves its repository out', async () => {
  published = [repository(1, 'leaving')];
  await open('#/all');
  await click('README of owner/leaving');
  expect(dialog()?.textContent).toContain('Get it');

  published = [repository(2, 'other')];
  generatedAt = '2026-12-28T03:00:00.000Z';
  await click('Refresh');
  expect(dialog()?.textContent).not.toContain('Get it');
  expect(dialog()?.textContent).toContain('no longer in the collected data');
  expect(dialog()?.querySelector('a')?.href).toBe('https://github.com/owner/leaving');
  expect(readmeRequests()).toHaveLength(1);
});

it('drops the flag of the snapshot when the current data no longer has it', async () => {
  userStateStore.update((state) => saveRepository(state, repository(1, 'cleared', SUSPECT)));
  published = [repository(1, 'cleared')];
  await open('#/saved');
  expect(document.querySelector('article')?.textContent).not.toContain('Suspect');
  await click('README of owner/cleared');
  expect(readmeRequests()).toHaveLength(1);
});

it('shows the README of a Caution repository under the warning', async () => {
  published = [repository(1, 'caution', CAUTION)];
  await open('#/all');
  await click('README of owner/caution');
  expect(readmeRequests()).toEqual(['https://api.github.com/repos/owner/caution/readme']);
  expect(dialog()?.textContent).toMatch(/Caution: unusual activity compared to stars.*Get it/s);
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
  const select = () => document.querySelector<HTMLSelectElement>('select[aria-label="Day"]');
  const dayRequests = () => requests.flatMap((url) => url.split('data/days/')[1] ?? []);
  const publishDays = (...days: string[]) => (history['index.json'] = () => Response.json({ days }));
  const publishDay = (day: string, ...repositories: TrendingRepository[]) =>
    (history[`${day}.json`] = () => Response.json({ generatedAt: `${day}T09:00:00.000Z`, repositories }));
  const pick = (day: string) =>
    settle(() => {
      select()!.value = day;
      select()!.dispatchEvent(new Event('change', { bubbles: true }));
    });

  beforeEach(() => {
    published = [repository(1, 'latest'), repository(2, 'both')];
    publishDays('2026-12-27', PAST, OLDEST);
    publishDay(PAST, repository(2, 'both'), repository(3, 'past'), repository(4, 'suspect', SUSPECT));
    publishDay(OLDEST, repository(5, 'oldest'));
  });

  it('shows a day once picked, and only downloads the days on display and those before them', async () => {
    await open('#/all');
    expect([...select()!.options].map(({ value }) => value)).toEqual(['', PAST, OLDEST]);
    expect(names()).toEqual(['owner/latest', 'owner/both']);
    expect(dayRequests()).toEqual(['index.json', `${PAST}.json`]);

    await pick(PAST);
    expect(names()).toEqual(['owner/both', 'owner/past']);
    expect(document.body.textContent).toContain('Past day: Dec 25, 2026');
    expect(document.body.textContent).toContain('2 repositories, 1 Suspect hidden');
    expect(new Set(dayRequests())).toEqual(new Set(['index.json', `${PAST}.json`, `${OLDEST}.json`]));

    await click('Back to latest');
    expect(names()).toEqual(['owner/latest', 'owner/both']);
    expect(document.body.textContent).not.toContain('Past day');
  });

  it('steps from one available day to the next, and stops at both ends', async () => {
    await open('#/all');
    await click('Next day');
    expect(select()?.value).toBe('');
    await click('Previous day');
    expect(select()?.value).toBe(PAST);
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
    await pick(PAST);
    expect(names()).toEqual(['owner/rust']);
  });

  it('offers the README only for repositories of the latest data, and saves and dismisses the others', async () => {
    await open('#/all');
    await pick(PAST);
    const readmeButtons = [...document.querySelectorAll('button[aria-label^="README of"]')];
    expect(readmeButtons.map((button) => button.getAttribute('aria-label'))).toEqual(['README of owner/both']);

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
    await pick(PAST);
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
    await pick(PAST);
    await pick(OLDEST);
    await settle(() => release(Response.json({ generatedAt, repositories: [repository(3, 'past')] })));
    expect(names()).toEqual(['owner/oldest']);
  });

  it('updates the list of days on refresh, and keeps it when that fails', async () => {
    await open('#/all');
    generatedAt = '2026-12-28T03:00:00.000Z';
    publishDays('2026-12-28', '2026-12-27', PAST);
    await click('Refresh');
    const values = () => [...select()!.options].map(({ value }) => value);
    expect(values()).toEqual(['', '2026-12-27', PAST]);

    delete history['index.json'];
    await click('Refresh');
    expect(values()).toEqual(['', '2026-12-27', PAST]);
  });

  it('has no day to choose without history', async () => {
    history = {};
    await open('#/all');
    expect(select()).toBeNull();
    expect(names()).toEqual(['owner/latest', 'owner/both']);
  });
});
