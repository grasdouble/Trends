import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { EmergingRepository, Flag, TrendingRepository } from '@grasdouble/trends_core';
import { createUserState, dismissRepository, saveRepository } from '@grasdouble/trends_core';

import { App } from '../App.tsx';
import { userStateStore } from '../storage/storage.ts';
import { travel } from './travel.ts';

const PAST = '2026-12-25';
const SUSPECT: Flag = { level: 'suspect', reasons: ['few-forks', 'few-contributions', 'few-watchers'] };
const CAUTION: Flag = { level: 'caution', reasons: ['few-forks', 'new-owner'] };
const DETAILS = {
  dailyStars: [...Array<number>(22).fill(1), 10, 0, 0, 0, 0, 0, 40, 50],
  createdOn: '2026-11-27',
  pushedOn: '2026-12-26',
  license: 'MIT',
  website: 'https://example.com/',
  forks: 1_234,
  issues: 12,
  pullRequests: 34,
  watchers: 56,
  latestRelease: { tag: 'v1.2.0', publishedOn: '2026-12-20' },
};

const repository = (id: number, details: Partial<TrendingRepository> = {}): TrendingRepository => ({
  id,
  fullName: `owner/r${id}`,
  url: `https://github.com/owner/r${id}`,
  description: `About ${id}`,
  language: null,
  topics: [],
  stars: 1_000,
  trends: { '7d': { gain: 90, score: 9 } },
  ...details,
});

let published: TrendingRepository[];
let emerging: EmergingRepository[] | undefined;
let past: TrendingRepository[];
let pastEmerging: EmergingRepository[] | undefined;
let generatedAt: string;
let isPartial: true | undefined;
let failing: boolean;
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
    (document.activeElement as HTMLElement | null)?.blur();
  };
  published = [repository(1, DETAILS), repository(2)];
  emerging = undefined;
  past = [];
  pastEmerging = undefined;
  generatedAt = '2026-12-27T10:00:00.000Z';
  isPartial = undefined;
  failing = false;
  requests = [];
  vi.stubGlobal('fetch', (url: string) => {
    if (failing) return Promise.reject(new TypeError('Failed to fetch'));
    if (url.includes('api.github.com')) {
      requests.push(url);
      return Promise.resolve(new Response('<article><p>Get it</p><script>alert(1)</script></article>'));
    }
    const file = url.split('data/')[1];
    if (file === 'trends.json')
      return Promise.resolve(Response.json({ generatedAt, isPartial, repositories: published, emerging }));
    if (file === 'days/index.json')
      return Promise.resolve(
        Response.json({ days: isPartial ? [PAST] : ['2026-12-27', PAST], emergingDays: pastEmerging && [PAST] })
      );
    if (file === `days/${PAST}.json`)
      return Promise.resolve(
        Response.json({ generatedAt: `${PAST}T10:00:00.000Z`, repositories: past, emerging: pastEmerging })
      );
    return Promise.resolve(new Response('', { status: 404 }));
  });
  localStorage.clear();
  userStateStore.replace(createUserState());
});

afterEach(() => {
  unmount();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const settle = (action: () => void) =>
  act(() => {
    action();
    return Promise.resolve();
  });

async function open(hash: string) {
  history.pushState(null, '', hash);
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  unmount = () => {
    act(() => root.unmount());
    container.remove();
  };
  await settle(() => root.render(<App />));
}

const page = () => document.querySelector('dialog')!;
const text = () => page().textContent;
const button = (name: string, within: ParentNode = page()) =>
  [...within.querySelectorAll('button')].find(
    (element) => (element.getAttribute('aria-label') ?? element.textContent.trim()) === name
  );
const click = (name: string) => settle(() => button(name)!.click());
const details = () =>
  Object.fromEntries<string>(
    [...page().querySelectorAll('dl > div')].map((entry) => [
      entry.querySelector('dt')!.textContent,
      entry.querySelector('dd')!.textContent,
    ])
  );
const windows = () =>
  [...page().querySelectorAll('table')]
    .filter((table) => table.textContent.includes('Window'))
    .flatMap((table) => [...table.querySelectorAll('tbody tr')])
    .map((row) => [...row.children].map((cell) => cell.textContent));
const similar = () =>
  [...page().querySelectorAll('ul a[href^="#/repo/"]')].map((link) => link.getAttribute('href')?.split('/').at(-1));
const externalLinks = () =>
  [...page().querySelectorAll<HTMLAnchorElement>('a[target="_blank"]')].map(({ href }) => href);
const stored = () => userStateStore.getSnapshot().userState;

describe('content', () => {
  it('tells the figures, with the gain of the windows where it is not trending', async () => {
    const topics = Array.from({ length: 9 }, (_, index) => `topic-${index}`);
    published = [repository(1, { ...DETAILS, topics })];
    await open('#/repo/OWNER/r1');
    for (const topic of topics) expect(text()).toContain(topic);
    expect(page().querySelector('svg[role="img"] title')?.textContent).toBe(
      'New stars per day from Nov 27 to Dec 26: 122 in total, at most 50 on Dec 26'
    );
    expect(windows()).toEqual([
      ['24h', '+50', 'Not trending'],
      ['7 days', '+90', '9.0'],
      ['14 days', '+106', 'Not trending'],
      ['1 month', '+122', 'Not trending'],
    ]);
    const days = [...page().querySelectorAll('details tbody tr')].map((row) => row.textContent);
    expect(days).toHaveLength(30);
    expect(days.slice(0, 2)).toEqual(['Dec 26, 202650', 'Dec 25, 202640']);
    expect(details()).toEqual({
      Forks: '1,234',
      'Issues, open and closed': '12',
      'Pull requests, open and closed': '34',
      Watchers: '56',
      'Latest release': 'v1.2.0Dec 20, 2026 (7 days ago)',
      License: 'MIT',
      Created: 'Nov 27, 2026 (30 days ago)',
      'Last push': 'Dec 26, 2026 (1 day ago)',
      Website: 'example.com',
    });
  });

  it('tells disabled issues and the absence of release', async () => {
    published = [repository(1, { ...DETAILS, issues: null, latestRelease: null })];
    await open('#/repo/owner/r1');
    expect(details()).toMatchObject({ 'Issues, open and closed': 'Disabled', 'Latest release': 'No release' });
  });

  it('leaves out, without a trace, what older data does not have', async () => {
    await open('#/repo/owner/r2');
    expect(windows()).toEqual([['7 days', '+90', '9.0']]);
    expect(details()).toEqual({});
    expect(page().querySelector('svg[role="img"]')).toBeNull();
    expect(text()).not.toMatch(/undefined|NaN|Details|Forks|License/);
  });

  it('has the Emerging figures, for a repository that is trending too or not', async () => {
    const measure = { gain: 40, usual: 12.5, acceleration: 3.2 };
    const { trends: _, ...only } = repository(3, DETAILS);
    emerging = [
      { ...repository(1), emerging: measure },
      { ...only, emerging: measure },
    ];
    await open('#/repo/owner/r1');
    expect(text()).toContain('acceleration×3.2');
    expect(windows()[1]).toEqual(['7 days', '+90', '9.0']);
    unmount();
    await open('#/repo/owner/r3');
    expect(text()).toContain('acceleration×3.2');
    expect(windows().map(([, , score]) => score)).toEqual(Array(4).fill('Not trending'));
  });

  it('requests the README on demand only, and sanitizes it', async () => {
    published = [repository(1, { ...DETAILS, flag: CAUTION })];
    await open('#/repo/owner/r1');
    expect(text()).toContain('Caution: unusual activity');
    expect(requests).toEqual([]);
    await click('Show README');
    expect(requests).toEqual(['https://api.github.com/repos/owner/r1/readme']);
    expect(text()).toContain('Get it');
    expect(page().querySelector('script')).toBeNull();
  });

  it('lists similar repositories of the current data, unless there is none', async () => {
    const topics = ['cli'];
    published = [
      repository(1, { topics }),
      repository(2, { topics }),
      repository(3, { topics, flag: SUSPECT }),
      repository(4, { topics }),
      repository(5, { topics, language: 'PHP' }),
      repository(6),
    ];
    userStateStore.update((state) => ({
      ...dismissRepository(state, repository(4)),
      profile: { ...state.profile, exclusions: { languages: ['PHP'], topics: [] } },
    }));
    await open('#/repo/owner/r1');
    expect(similar()).toEqual(['r2']);
    expect(text().indexOf('README')).toBeLessThan(text().indexOf('Similar repositories'));
    unmount();
    await open('#/repo/owner/r6');
    expect(text()).not.toContain('Similar repositories');
  });
});

describe('a Suspect repository', () => {
  it('has neither README, website nor share', async () => {
    published = [repository(1, { ...DETAILS, flag: SUSPECT })];
    await open('#/repo/owner/r1');
    expect(text()).toContain('Suspect: unusual activity compared to stars');
    expect(button('Show README')).toBeUndefined();
    expect(button('Share')).toBeUndefined();
    expect(externalLinks()).toEqual(['https://github.com/owner/r1']);
  });

  it('is one on a past day too, as soon as either data says so', async () => {
    past = [repository(1, DETAILS)];
    published = [repository(1, { ...DETAILS, flag: SUSPECT })];
    await open(`#/repo/owner/r1?day=${PAST}`);
    expect(text()).toContain('Suspect: unusual activity compared to stars');
    expect(button('Show README')).toBeUndefined();
    expect(button('Share')).toBeUndefined();
    expect(externalLinks()).toEqual(['https://github.com/owner/r1']);
  });
});

describe('a past day', () => {
  beforeEach(() => {
    past = [repository(1, { stars: 700 }), repository(9, { ...DETAILS, stars: 300 })];
  });

  it('is kept from the list, and in the shared address', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { userAgent: '', clipboard: { writeText } });
    await open(`#/all?day=${PAST}`);
    await settle(() => document.querySelector<HTMLElement>('main h2 a')!.click());
    expect(location.hash).toBe(`#/repo/owner/r1?day=${PAST}`);
    expect(text()).toContain('Past day: Dec 25, 2026');
    expect(text()).toContain('700 stars in total');
    expect(button('Show README')).toBeDefined();
    await click('Share');
    expect(writeText).toHaveBeenCalledWith(`${location.origin}/#/repo/owner/r1?day=${PAST}`);
    expect(text()).toContain('Link to owner/r1 copied');
    await travel(() => history.back());
    expect(location.hash).toBe(`#/all?day=${PAST}`);
  });

  it('has the figures of a repository that left the data, but neither its website nor its README', async () => {
    await open(`#/repo/owner/r9?day=${PAST}`);
    expect(text()).toContain('300 stars in total');
    expect(text()).toContain('No longer in the collected data');
    expect(button('Show README')).toBeUndefined();
    expect(externalLinks()).toEqual(['https://github.com/owner/r9']);
    await click('Save owner/r9');
    expect(stored().saved).toMatchObject([{ id: 9, stars: 300, savedOn: PAST }]);
  });

  describe('of Emerging', () => {
    const measure = { gain: 40, usual: 12.5, acceleration: 3.2 };
    const pastOnly = (details: Partial<TrendingRepository> = {}): EmergingRepository => {
      const { trends: _, ...rest } = repository(5, { ...DETAILS, stars: 250, ...details });
      return { ...rest, emerging: measure };
    };

    it('has a repository that is only Emerging, from the list and from its shared address', async () => {
      const writeText = vi.fn(() => Promise.resolve());
      vi.stubGlobal('navigator', { userAgent: '', clipboard: { writeText } });
      pastEmerging = [pastOnly()];
      published.push(repository(5));
      await open(`#/emerging?day=${PAST}`);
      await settle(() => document.querySelector<HTMLElement>('main h2 a')!.click());
      const address = `#/repo/owner/r5?day=${PAST}`;
      expect(location.hash).toBe(address);
      await click('Share');
      expect(writeText).toHaveBeenCalledWith(`${location.origin}/${address}`);
      unmount();

      await open(address);
      expect(text()).toContain('Past day: Dec 25, 2026');
      expect(text()).toContain('250 stars in total');
      expect(text()).toContain('acceleration×3.2');
      expect(windows().map(([, , score]) => score)).toEqual(Array(4).fill('Not trending'));
      expect(button('Show README')).toBeDefined();
    });

    it('has both measures of a repository that was trending too', async () => {
      pastEmerging = [{ ...repository(1, { stars: 700 }), emerging: measure }];
      await open(`#/repo/owner/r1?day=${PAST}`);
      expect(windows()).toEqual([['7 days', '+90', '9.0']]);
      expect(text()).toContain('acceleration×3.2');
    });

    it.each([
      ['that day', SUSPECT, undefined],
      ['since', undefined, SUSPECT],
    ])('does not offer the README of a repository that is Suspect %s', async (_, flagThen, flagNow) => {
      pastEmerging = [pastOnly({ flag: flagThen })];
      published.push(repository(5, { flag: flagNow }));
      await open(`#/repo/owner/r5?day=${PAST}`);
      expect(text()).toContain('250 stars in total');
      expect(text()).toContain('Suspect: unusual activity compared to stars');
      expect(button('Show README')).toBeUndefined();
      expect(button('Share')).toBeUndefined();
      expect(externalLinks()).toEqual(['https://github.com/owner/r5']);
    });
  });

  it.each([
    ['is not published', '#/repo/owner/r1?day=2026-12-01'],
    ['does not have it', `#/repo/owner/r2?day=${PAST}`],
  ])('gives way to the latest data, and says so, when it %s', async (_, hash) => {
    await open(hash);
    expect(text()).toContain('are not available. These are the latest ones.');
    expect(text()).toContain('1,000 stars in total');
  });
});

describe('a repository that is not in the current data', () => {
  const snapshot = repository(8, { ...DETAILS, topics: ['cli'], stars: 4_321 });
  const expectNoFigure = () => {
    expect(text()).not.toMatch(/4,321|stars|Forks|Trend score/);
    expect(page().querySelector('table, dl, svg[role="img"]')).toBeNull();
    expect(button('Show README')).toBeUndefined();
    expect(requests).toEqual([]);
  };

  it.each([
    ['saved', saveRepository],
    ['dismissed', dismissRepository],
  ])('only shows what is known of a %s one', async (route, keep) => {
    userStateStore.update((state) => keep(state, snapshot));
    await open(`#/${route}`);
    await settle(() => document.querySelector<HTMLElement>('main h2 a')!.click());
    expect(text()).toContain('About 8');
    expect(text()).toContain('cli');
    expect(text()).toContain('No longer in the collected data');
    expect(externalLinks()).toEqual(['https://github.com/owner/r8']);
    expectNoFigure();
  });

  it('is told unknown when it comes from a link', async () => {
    await open('#/repo/someone/else');
    expect(text()).toContain('This repository is not in the current data');
    expect(externalLinks()).toEqual(['https://github.com/someone/else']);
    expectNoFigure();
  });

  it('is found by its id when it was renamed since it was saved', async () => {
    userStateStore.update((state) => saveRepository(state, { ...repository(1), fullName: 'owner/old' }));
    await open('#/repo/owner/old');
    expect(page().querySelector('h2')?.textContent).toBe('owner/r1');
    expect(text()).toContain('1,000 stars in total');
  });

  it('is not told unknown when the data could not be loaded, which can be tried again', async () => {
    failing = true;
    await open('#/repo/owner/r1');
    expect(text()).toContain('The data could not be loaded');
    expect(text()).not.toContain('not in the current data');
    failing = false;
    await click('Try again');
    expect(text()).toContain('1,000 stars in total');
  });

  it('loses its README when newer data leaves it out', async () => {
    published = [repository(1), repository(2)];
    await open('#/all');
    await settle(() => document.querySelector<HTMLElement>('main h2 a')!.click());
    await click('Show README');
    expect(text()).toContain('Get it');
    published = [repository(2)];
    generatedAt = '2026-12-28T10:00:00.000Z';
    await settle(() => button('Refresh', document)!.click());
    expect(text()).not.toContain('Get it');
    expect(text()).toContain('not in the current data');
  });

  it('shows nothing for an address that is not one of a repository', async () => {
    await open('#/repo/owner/..');
    expect(page()).toBeNull();
    expect(document.querySelectorAll('article')).toHaveLength(2);
  });
});

describe('actions', () => {
  it('saves and unsaves, with a message in the page', async () => {
    await open('#/repo/owner/r1');
    await click('Save owner/r1');
    expect(stored().saved).toHaveLength(1);
    await click('Saved: remove owner/r1');
    expect(stored().saved).toEqual([]);
    expect(text()).toContain('Removed owner/r1 from Saved');
    await click('Undo');
    expect(stored().saved).toHaveLength(1);
  });

  it('closes on Dismiss, which can be undone, with the focus on the next repository', async () => {
    await open('#/all');
    await settle(() => document.querySelector<HTMLElement>('main h2 a')!.click());
    await travel(() => button('Dismiss')!.click());
    expect(page()).toBeNull();
    expect(location.hash).toBe('#/all');
    expect(stored().dismissed).toMatchObject([{ id: 1 }]);
    expect(document.activeElement?.textContent).toBe('owner/r2');
    expect([...document.querySelectorAll('[role="status"]')].at(-1)?.textContent).toBe('Dismissed owner/r1Undo');
    await settle(() => button('Undo', document)!.click());
    expect(stored().dismissed).toEqual([]);
  });

  it('restores a dismissed repository instead', async () => {
    userStateStore.update((state) => dismissRepository(state, repository(1)));
    await open('#/repo/owner/r1');
    expect(button('Dismiss')).toBeUndefined();
    await click('Restore');
    expect(stored().dismissed).toEqual([]);
    expect(button('Dismiss')).toBeDefined();
  });

  it('shares its own address, while the card shares the one on GitHub', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { userAgent: '', clipboard: { writeText } });
    userStateStore.update((state) => saveRepository(state, repository(2)));
    await open('#/all?search=r1');
    await settle(() => button('Share owner/r1', document)!.click());
    expect(writeText).toHaveBeenLastCalledWith('https://github.com/owner/r1');
    await settle(() => document.querySelector<HTMLElement>('main h2 a')!.click());
    await click('Share');
    expect(writeText).toHaveBeenLastCalledWith(`${location.origin}/#/repo/owner/r1`);
  });
});

it('keeps the page of a repository that partial data lacks, with its last complete figures', async () => {
  isPartial = true;
  past = [repository(7, { ...DETAILS, stars: 700 })];
  await open('#/repo/owner/r7');
  expect(text()).toContain('700 stars in total');
  expect(text()).not.toContain('No longer in the collected data');
  expect(page().querySelector('time')?.dateTime).toBe(`${PAST}T10:00:00.000Z`);
  expect(button('Show README')).toBeDefined();
  // Its stars are not those of today.
  await click('Save owner/r7');
  expect(stored().saved).toMatchObject([{ id: 7, stars: 700, savedOn: PAST }]);
});
