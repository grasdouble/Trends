import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Flag, TrendingRepository } from '@grasdouble/trends_core';
import { createUserState, dismissRepository, saveRepository } from '@grasdouble/trends_core';

import { App } from '../App.tsx';
import { userStateStore } from '../storage/storage.ts';

const SUSPECT: Flag = { level: 'suspect', reasons: ['few-forks', 'few-contributions', 'few-watchers'] };
const PAST = '2026-12-25';
const OLDEST = '2026-12-22';
const DETAILS = {
  dailyStars: [...Array<number>(22).fill(0), 10, 0, 0, 0, 0, 0, 40, 50],
  createdOn: '2026-12-24',
  pushedOn: '2026-12-27',
  license: 'MIT',
  website: 'https://example.com/',
};

/** Ranked by ascending id. */
const repository = (id: number, details: Partial<TrendingRepository> = {}): TrendingRepository => ({
  id,
  fullName: `owner/r${id}`,
  url: `https://github.com/owner/r${id}`,
  description: null,
  language: null,
  topics: [],
  stars: 1_000,
  trends: { '24h': { gain: 50, score: 100 - id }, '7d': { gain: 90, score: 100 - id } },
  ...details,
});
/** In this order, whatever the ids. */
const ranked = (...repositories: TrendingRepository[]) =>
  repositories.map((entry, index) => ({ ...entry, trends: { '7d': { gain: 90, score: 100 - index } } }));

let files: Record<string, () => Response | Promise<Response>>;
let requests: string[];
let unmount: () => void;

const publish = (file: string, day: string, repositories: TrendingRepository[]) =>
  (files[file] = () => Response.json({ generatedAt: `${day}T10:00:00.000Z`, repositories }));

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal('scrollTo', vi.fn());
  files = {};
  requests = [];
  vi.stubGlobal('fetch', async (url: string) => {
    const file = url.split('data/')[1] ?? '';
    requests.push(file);
    return (await files[file]?.()) ?? new Response('', { status: 404 });
  });
  localStorage.clear();
  userStateStore.replace(createUserState());
});

afterEach(() => {
  unmount();
  vi.unstubAllGlobals();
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

async function click(name: string) {
  const button = [...document.querySelectorAll('button')].find(
    (element) => (element.getAttribute('aria-label') ?? element.textContent) === name
  );
  if (!button) throw new Error(`No button "${name}"`);
  await settle(() => button.click());
}

const facts = () => [...document.querySelectorAll('ul[aria-label="Facts"] li')].map((fact) => fact.textContent);
const website = () => document.querySelector<HTMLAnchorElement>('a[aria-label^="Website of"]');
const curve = () => document.querySelector('article svg[role="img"]');
/** Days drawn as other days and as days of the window. */
const bars = () =>
  [...(curve()?.querySelectorAll('path') ?? [])].map((path) =>
    [...(path.getAttribute('d') ?? '').matchAll(/M(\d+)/g)].map(([, day]) => Number(day))
  );

describe('star curve and facts', () => {
  it('describe a trending repository, as of the collection', async () => {
    publish('trends.json', '2026-12-27', [repository(1, DETAILS)]);
    await open('#/all');
    expect(facts()).toEqual(['Created 3 days ago', 'MIT', 'Last push today', 'Website']);
    expect(website()?.href).toBe('https://example.com/');
    expect(website()?.rel).toBe('noopener noreferrer');
    // At 10:00 UTC on the 27th, the last complete day is the 26th.
    expect(curve()?.querySelector('title')?.textContent).toBe(
      'New stars per day from Nov 27 to Dec 26: 100 in total, at most 50 on Dec 26'
    );
    expect(bars()).toEqual([[22], [28, 29]]);
  });

  it('highlight the days of the window', async () => {
    publish('trends.json', '2026-12-27', [repository(1, DETAILS)]);
    await open('#/all?window=24h');
    expect(bars()).toEqual([[22, 28], [29]]);
  });

  it('tell a repository without license from one with a license that GitHub does not recognize', async () => {
    publish('trends.json', '2026-12-27', [repository(1, { license: null }), repository(2, { license: 'Other' })]);
    await open('#/all');
    expect(facts()).toEqual(['No license', 'Other license']);
  });

  it('are absent, without a trace, from data published before they existed', async () => {
    publish('trends.json', '2026-12-27', [repository(1)]);
    await open('#/all');
    expect(document.querySelector('article')?.textContent).toContain('Total stars');
    expect(document.querySelector('ul[aria-label="Facts"]')).toBeNull();
    expect(curve()).toBeNull();
  });

  it('never link to the website of a Suspect repository, nor to something else than a web page', async () => {
    publish('trends.json', '2026-12-27', [
      repository(1, { ...DETAILS, flag: SUSPECT }),
      repository(2, { ...DETAILS, website: 'javascript:alert(1)' }),
    ]);
    await open('#/all');
    expect(facts()).toHaveLength(3);
    expect(website()).toBeNull();
    await click('Show only Suspect');
    expect(facts()).toHaveLength(3);
    expect(website()).toBeNull();
  });

  it('are those of a past day, whose repositories that left the data have no website', async () => {
    publish('trends.json', '2026-12-27', [repository(1, DETAILS)]);
    publish(`days/${PAST}.json`, PAST, [repository(1, { ...DETAILS, pushedOn: PAST }), repository(2, DETAILS)]);
    files['days/index.json'] = () => Response.json({ days: ['2026-12-27', PAST] });
    await open(`#/all?day=${PAST}`);
    expect(facts()).toEqual([
      ...['Created 1 day ago', 'MIT', 'Last push today', 'Website'],
      ...['Created 1 day ago', 'MIT', 'Last push today'],
    ]);
    expect(curve()?.querySelector('title')?.textContent).toContain('to Dec 24:');
  });

  it.each([
    ['saved', saveRepository],
    ['dismissed', dismissRepository],
  ])('are shown on the %s page from the current data only, and never stored', async (route, keep) => {
    userStateStore.update((state) => keep(keep(state, repository(1, DETAILS)), repository(2, DETAILS)));
    expect(localStorage.getItem('trends:user-state')).not.toMatch(/dailyStars|createdOn|pushedOn|license|website/);
    publish('trends.json', '2026-12-27', [repository(1, DETAILS)]);
    await open(`#/${route}`);
    expect(document.querySelectorAll('article')).toHaveLength(2);
    expect(facts()).toEqual(['Created 3 days ago', 'MIT', 'Last push today', 'Website']);
    expect(document.querySelectorAll('article svg[role="img"]')).toHaveLength(1);
    expect(bars()).toEqual([[22, 28, 29], []]);
    // Nothing to compare ranks with here.
    expect(requests.filter((file) => file.startsWith('days/2'))).toEqual([]);
  });
});

describe('rank change', () => {
  /** Mark and wording of each card. */
  const changes = () =>
    [...document.querySelectorAll('article h2')].map((title) => title.querySelector('[title*="Dec"]')?.textContent);
  const marks = () =>
    [...document.querySelectorAll('article h2')].map(
      (title) => title.querySelector('[title*="Dec"] > [aria-hidden]')?.textContent
    );

  beforeEach(() => {
    files['days/index.json'] = () => Response.json({ days: ['2026-12-27', PAST, OLDEST] });
    publish('trends.json', '2026-12-27', ranked(repository(3), repository(2), repository(1), repository(4)));
    publish(`days/${PAST}.json`, PAST, ranked(repository(1), repository(2), repository(3)));
    publish(`days/${OLDEST}.json`, OLDEST, ranked(repository(2), repository(1)));
  });

  it('compares with the closest earlier day, in words too', async () => {
    await open('#/all');
    expect(changes()).toEqual([
      '+2, up 2 ranks since Dec 25, ',
      '=, same rank as on Dec 25, ',
      '-2, down 2 ranks since Dec 25, ',
      'New, not in the ranking of Dec 25, ',
    ]);
  });

  it('compares a past day with the one before it, and the first one with nothing', async () => {
    await open(`#/all?day=${PAST}`);
    expect(marks()).toEqual(['+1', '-1', 'New']);
    await click('Previous day');
    expect(marks()).toEqual([undefined, undefined]);
  });

  it('does not depend on the search nor on the filters', async () => {
    await open('#/all?search=r1');
    expect(marks()).toEqual(['-2']);
  });

  it('applies the exclusions, Dismissed and the view to both days', async () => {
    const rust = { language: 'Rust' };
    publish('trends.json', '2026-12-27', ranked(repository(5), repository(3, rust), repository(4, rust)));
    publish(
      `days/${PAST}.json`,
      PAST,
      ranked(repository(1, { ...rust, topics: ['web'] }), repository(2, rust), repository(4, rust), repository(3, rust))
    );
    userStateStore.update((state) => ({
      ...dismissRepository(state, repository(2)),
      profile: {
        ...state.profile,
        tastes: { languages: ['Rust'], topics: [] },
        exclusions: { languages: [], topics: ['web'] },
      },
    }));
    await open('#/for-you');
    expect(marks()).toEqual(['+1', '-1']);
  });

  it('leaves the Suspect repositories out of both days, and is absent from their mode', async () => {
    const suspect = repository(9, { flag: SUSPECT });
    publish('trends.json', '2026-12-27', ranked(suspect, repository(1)));
    publish(`days/${PAST}.json`, PAST, ranked(suspect, repository(1)));
    await open('#/all');
    expect(marks()).toEqual(['=']);
    await click('Show only Suspect');
    expect(marks()).toEqual([undefined]);
    await click('Back to all');
    expect(marks()).toEqual(['=']);
  });

  it('comes after the list, without delaying it', async () => {
    let release!: (response: Response) => void;
    files[`days/${PAST}.json`] = () => new Promise((resolve) => (release = resolve));
    await open('#/all');
    expect(marks()).toEqual([undefined, undefined, undefined, undefined]);
    await settle(() => release(Response.json({ generatedAt: `${PAST}T10:00:00.000Z`, repositories: [] })));
    expect(marks()).toEqual(['New', 'New', 'New', 'New']);
  });

  it('is not requested before the day on display is there', async () => {
    let release!: (response: Response) => void;
    files[`days/${PAST}.json`] = () => new Promise((resolve) => (release = resolve));
    await open(`#/all?day=${PAST}`);
    expect(requests).not.toContain(`days/${OLDEST}.json`);
    await settle(() =>
      release(Response.json({ generatedAt: `${PAST}T10:00:00.000Z`, repositories: ranked(repository(1)) }))
    );
    expect(requests).toContain(`days/${OLDEST}.json`);
  });

  it.each([
    ['cannot be loaded', () => (files[`days/${PAST}.json`] = () => new Response('', { status: 503 }))],
    ['is missing', () => delete files[`days/${PAST}.json`]],
    ['does not exist', () => delete files['days/index.json']],
  ])('is absent, without a message, when the previous day %s', async (_, prepare) => {
    prepare();
    await open('#/all');
    expect(marks()).toEqual([undefined, undefined, undefined, undefined]);
    expect(document.body.textContent).not.toMatch(/not available|could not/);
  });
});
