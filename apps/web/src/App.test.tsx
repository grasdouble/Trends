import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Flag, TrendingRepository } from '@grasdouble/trends_core';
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
  vi.stubGlobal('fetch', async (url: string) => {
    requests.push(url);
    if (!url.endsWith('data/trends.json')) return new Response(README_HTML);
    await dataGate;
    return Response.json({ generatedAt, repositories: published });
  });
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

async function click(name: string) {
  const button = [...document.querySelectorAll('button')].find(
    (element) => (element.getAttribute('aria-label') ?? element.textContent) === name
  );
  if (!button) throw new Error(`No button "${name}"`);
  await settle(() => button.click());
}

it('hides Suspect repositories until asked, and explains both levels', async () => {
  published = [repository(1, 'suspect', SUSPECT), repository(2, 'caution', CAUTION), repository(3, 'plain')];
  await open('#/all');
  expect(names()).toEqual(['owner/caution', 'owner/plain']);
  expect(document.body.textContent).toContain('2 repositories, 1 Suspect hidden');
  expect(document.querySelector('article')?.textContent).toContain('Few forks for this number of stars');

  await click('Show Suspect');
  expect(names()).toEqual(['owner/suspect', 'owner/caution', 'owner/plain']);
  await click('Hide Suspect');
  expect(names()).toEqual(['owner/caution', 'owner/plain']);
});

it('offers to show the Suspect repositories when a view has nothing else', async () => {
  published = [repository(1, 'suspect', SUSPECT)];
  await open('#/all');
  expect(document.body.textContent).toContain('Only Suspect repositories in this window');
  await click('Show Suspect');
  expect(names()).toEqual(['owner/suspect']);
});

it('never requests the README of a Suspect repository', async () => {
  published = [repository(1, 'suspect', SUSPECT)];
  await open('#/all');
  await click('Show Suspect');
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
