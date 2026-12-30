import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { EmergingRepository, Flag, TrendingRepository } from '@grasdouble/trends_core';
import { createUserState, dismissRepository, saveRepository } from '@grasdouble/trends_core';

import { App } from '../App.tsx';
import { userStateStore } from '../storage/storage.ts';

const SUSPECT: Flag = { level: 'suspect', reasons: ['few-forks', 'few-contributions', 'few-watchers'] };
const PAST = '2026-12-25';

const repository = (id: number, name: string, details: Partial<TrendingRepository> = {}): TrendingRepository => ({
  id,
  fullName: `owner/${name}`,
  url: `https://github.com/owner/${name}`,
  description: null,
  language: null,
  topics: [],
  stars: 1_000,
  trends: { '7d': { gain: 100, score: 1_000 - id } },
  ...details,
});

const emergingRepository = (
  id: number,
  name: string,
  acceleration: number,
  details: Partial<EmergingRepository> = {}
) => {
  const { trends: _, ...rest } = repository(id, name);
  return { ...rest, stars: 400, emerging: { gain: 40, usual: 12.5, acceleration }, ...details };
};

let published: TrendingRepository[];
let emerging: EmergingRepository[] | undefined;
let files: Record<string, () => Response | Promise<Response>>;
let unmount: () => void;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal('scrollTo', vi.fn());
  published = [repository(1, 'both', { language: 'Rust' }), repository(2, 'trending')];
  emerging = [
    emergingRepository(3, 'only', 3.14, { language: 'Go', dailyStars: Array<number>(30).fill(2) }),
    emergingRepository(1, 'both', 5, { language: 'Rust' }),
    emergingRepository(4, 'shady', 9, { flag: SUSPECT, website: 'https://example.com' }),
  ];
  files = {
    'trends.json': () => Response.json({ generatedAt: '2026-12-27T03:00:00.000Z', repositories: published, emerging }),
    'days/index.json': () => Response.json({ days: ['2026-12-27', PAST] }),
    [`days/${PAST}.json`]: () =>
      Response.json({
        generatedAt: `${PAST}T09:00:00.000Z`,
        repositories: [repository(2, 'trending')],
        emerging: [emergingRepository(9, 'past', 4)],
      }),
  };
  vi.stubGlobal('fetch', async (url: string) => {
    return (await files[url.split('data/')[1] ?? '']?.()) ?? new Response('', { status: 404 });
  });
  localStorage.clear();
  userStateStore.replace(createUserState());
});

afterEach(() => {
  unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const settle = (action: () => void) =>
  act(() => {
    action();
    return Promise.resolve();
  });

async function open(hash: string) {
  // A link opened from elsewhere, without the `hashchange` event of the previous test.
  history.pushState(null, '', hash);
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  unmount = () => {
    act(() => root.unmount());
    container.remove();
  };
  await settle(() => root.render(<App />));
}

/** Rank and name of each card, without the rank change. */
const cards = () =>
  [...document.querySelectorAll('article h2')].map((title) => {
    const rank = title.querySelector('span > span')?.textContent ?? '';
    return rank + (title.querySelector('a')?.textContent.split(' (')[0]?.trim() ?? '');
  });
const button = (name: string) =>
  [...document.querySelectorAll('button')].find(
    (element) => (element.getAttribute('aria-label') ?? element.textContent) === name
  );
async function click(name: string) {
  const target = button(name);
  if (!target) throw new Error(`No button "${name}"`);
  target.focus();
  await settle(() => target.click());
}
const field = () => document.querySelector<HTMLInputElement>('input[type="search"]');
const count = () => document.querySelector('[role="tabpanel"] [role="status"]')?.textContent;
const selectedTab = () => document.querySelector('[role="tab"][aria-selected="true"]')?.textContent;
const link = (name: string) =>
  [...document.querySelectorAll('nav a')].find((element) => element.textContent === name) as HTMLAnchorElement;

const enter = (value: string) =>
  settle(() => {
    const input = field()!;
    // React ignores a value set through the property it overrides.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });

const windows = () => document.querySelector('[role="radiogroup"][aria-label="Window"]');
const day = () => document.querySelector<HTMLSelectElement>('select[aria-label="Day"]');
const measures = () => [...document.querySelectorAll('article:first-of-type dl')].at(0)?.textContent;

describe('Emerging', () => {
  it('lists every Emerging repository by acceleration, with its measures and without rankings', async () => {
    await open('#/emerging');
    expect(selectedTab()).toBe('Emerging');
    expect(cards()).toEqual(['1owner/both', '2owner/only']);
    expect(count()).toBe('2 repositories, 1 Suspect hidden');
    expect(measures()).toBe('Acceleration×5.07-day gain+40Usual week12.5Total stars400');
    expect(windows()).toBeNull();
    expect(day()).toBeNull();
    expect(document.querySelector('[title*="ranking of"]')).toBeNull();
    // The last 7 of 30 days.
    expect(document.querySelector('svg[role="img"] rect:last-of-type')?.getAttribute('x')).toBe('23');
  });

  it('shows the acceleration and the gain in a compact row', async () => {
    localStorage.setItem('trends:list-layout', 'rows');
    await open('#/emerging');
    const row = document.querySelectorAll('ol > li')[1]?.textContent;
    expect(row).toContain('Acceleration ×3.1');
    expect(row).toContain('7-day gain +40');
    expect(row).not.toContain('Score');
  });

  it('never leaks into the other views, their past days nor their rank changes', async () => {
    for (const view of ['all', 'for-you']) {
      userStateStore.update((state) => ({
        ...state,
        profile: { ...state.profile, tastes: { languages: ['Go', 'Rust'], topics: [] } },
      }));
      await open(`#/${view}?window=7d`);
      expect(cards()).toEqual(view === 'all' ? ['1owner/both', '2owner/trending'] : ['1owner/both']);
      expect(document.querySelector('[title*="ranking of"]')?.getAttribute('title')).toContain('not in the ranking');
      unmount();
    }
    await open(`#/all?day=${PAST}`);
    expect(cards()).toEqual(['1owner/trending']);
  });

  it('ignores the tastes, but neither the exclusions nor the dismissed repositories', async () => {
    userStateStore.update((state) =>
      dismissRepository(
        {
          ...state,
          profile: {
            ...state.profile,
            tastes: { languages: ['Zig'], topics: [] },
            exclusions: { languages: ['rust'], topics: [] },
          },
        },
        repository(3, 'only')
      )
    );
    await open('#/');
    expect(selectedTab()).toBe('For you');
    unmount();
    await open('#/emerging');
    expect(cards()).toEqual([]);
    await click('Show only Suspect');
    expect(cards()).toEqual(['1owner/shady']);
    expect(document.querySelector('[aria-label="Website of owner/shady"]')).toBeNull();
    expect(button('Share owner/shady')).toBeUndefined();
  });

  it('narrows with the search and the filters, which other views keep', async () => {
    await open('#/emerging?language=Go');
    expect(cards()).toEqual(['2owner/only']);
    await click('Search');
    await enter('nothing');
    expect(document.body.textContent).toContain('Nothing in this view matches your search and filters.');
    await click('Clear search and filters');
    expect(cards()).toHaveLength(2);
  });

  it('gives the window and the day back to the other views', async () => {
    await open(`#/all?window=14d&day=${PAST}`);
    await click('Emerging');
    expect(location.hash).toBe('#/emerging');
    expect(cards()).toHaveLength(2);
    await click('All');
    expect(location.hash).toBe(`#/all?window=14d&day=${PAST}`);

    await click('Emerging');
    await settle(() => link('Saved').click());
    expect(link('Trending').getAttribute('href')).toBe(`#/all?window=14d&day=${PAST}`);
  });

  it('is not what a plain address opens', async () => {
    await open('#/emerging');
    await settle(() => link('Saved').click());
    expect(link('Trending').getAttribute('href')).toBe('#/');
  });

  it('says when the data is older than the view, and still offers to refresh', async () => {
    emerging = undefined;
    await open('#/emerging');
    expect(cards()).toEqual([]);
    expect(document.body.textContent).toContain('Emerging repositories appear after the next collection.');
    emerging = [emergingRepository(3, 'only', 3)];
    files['trends.json'] = () =>
      Response.json({ generatedAt: '2026-12-28T10:00:00.000Z', repositories: published, emerging });
    await click('Refresh');
    expect(cards()).toEqual(['1owner/only']);
  });

  it('says when nothing is Emerging', async () => {
    emerging = [];
    await open('#/emerging');
    expect(document.body.textContent).toContain('No Emerging repository today');
  });

  it('is not Trending on the Saved page, where its data is still current', async () => {
    userStateStore.update((state) => [1, 2, 3].reduce((s, id) => saveRepository(s, repository(id, `r${id}`)), state));
    await open('#/saved');
    const notes = [...document.querySelectorAll('article')].map(
      (card) => /(Trending|Emerging) now/.exec(card.textContent)?.[0]
    );
    expect(notes).toEqual(['Emerging now', 'Trending now', 'Trending now']);
    expect(button('README of owner/only')).toBeDefined();
  });
});
