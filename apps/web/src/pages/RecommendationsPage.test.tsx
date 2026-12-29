import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Flag, TrendingRepository } from '@grasdouble/trends_core';
import { createUserState, dismissRepository, saveRepository } from '@grasdouble/trends_core';

import { App } from '../App.tsx';
import { userStateStore } from '../storage/storage.ts';

const SUSPECT: Flag = { level: 'suspect', reasons: ['few-forks', 'few-contributions', 'few-watchers'] };
const CAUTION: Flag = { level: 'caution', reasons: ['few-forks', 'new-owner'] };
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

let published: TrendingRepository[];
let files: Record<string, () => Response | Promise<Response>>;
let unmount: () => void;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal('scrollTo', vi.fn());
  published = [
    repository(1, 'alpha', { language: 'Rust', topics: ['cli', 'tui'] }),
    repository(2, 'beta', { language: 'Go', topics: ['cli'], description: 'Finds needles' }),
    repository(3, 'shady', { language: 'Rust', topics: ['cli'], flag: SUSPECT }),
    repository(4, 'gamma', { language: 'Rust', topics: ['web'], flag: CAUTION }),
  ];
  files = {
    'trends.json': () => Response.json({ generatedAt: '2026-12-27T03:00:00.000Z', repositories: published }),
    'days/index.json': () => Response.json({ days: ['2026-12-27', PAST] }),
    [`days/${PAST}.json`]: () =>
      Response.json({ generatedAt: `${PAST}T09:00:00.000Z`, repositories: [repository(9, 'past')] }),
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

const traverse = (move: () => void) =>
  act(
    () =>
      new Promise<void>((resolve) => {
        window.addEventListener('hashchange', () => resolve(), { once: true });
        move();
      })
  );
const back = () => traverse(() => history.back());
const forward = () => traverse(() => history.forward());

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
const text = () => document.body.textContent;
const selectedWindow = () => document.querySelector('label:has(:checked)')?.textContent;
const selectedTab = () => document.querySelector('[role="tab"][aria-selected="true"]')?.textContent;
const link = (name: string) =>
  [...document.querySelectorAll('nav a')].find((element) => element.textContent === name) as HTMLAnchorElement;

/** Types one character at a time. */
async function type(value: string) {
  for (let length = 1; length <= value.length; length++) await enter(value.slice(0, length));
}
const enter = (value: string) =>
  settle(() => {
    const input = field()!;
    // React ignores a value set through the property it overrides.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });

describe('search', () => {
  it('opens from a button, and keeps the rank of what it finds', async () => {
    await open('#/all');
    expect(field()).toBeNull();
    expect(cards()).toEqual(['1owner/alpha', '2owner/beta', '3owner/gamma']);

    await click('Search');
    expect(document.activeElement).toBe(field());
    await type('needle');
    expect(cards()).toEqual(['2owner/beta']);
    expect(count()).toBe('1 of 3 repositories');

    await click('Clear and close the search');
    expect(field()).toBeNull();
    expect(document.activeElement).toBe(button('Search'));
    expect(cards()).toHaveLength(3);
    expect(count()).toBe('3 repositories, 1 Suspect hidden');
  });

  it('covers the repositories that the list does not render yet', async () => {
    published = Array.from({ length: 100 }, (_, index) => repository(index + 1, `number-${index + 1}`));
    await open('#/all');
    expect(cards()).toHaveLength(30);
    await click('Search');
    await enter('number-97');
    expect(cards()).toEqual(['97owner/number-97']);
  });

  it('leaves out what the exclusions, Dismissed and the view leave out', async () => {
    userStateStore.update((state) => ({
      ...dismissRepository(state, published[1]!),
      profile: {
        ...state.profile,
        tastes: { languages: ['Rust'], topics: [] },
        exclusions: { languages: [], topics: ['web'] },
      },
    }));
    published.push(repository(5, 'other', { topics: ['cli'] }));
    await open('#/for-you?search=owner');
    expect(cards()).toEqual(['1owner/alpha']);
    await click('All');
    expect(cards()).toEqual(['1owner/alpha', '2owner/other']);
  });

  it('only finds Suspect repositories in their mode, and says that they are hidden otherwise', async () => {
    await open('#/all?search=shady');
    expect(cards()).toEqual([]);
    expect(count()).toBe('0 of 3 repositories, 1 Suspect hidden');
    expect(text()).toContain('Only Suspect repositories match your search');

    await click('Show only Suspect');
    expect(cards()).toEqual(['1owner/shady']);
    expect(count()).toBe('1 of 1 Suspect repository shown');
    await enter('alpha');
    expect(text()).toContain('No Suspect repository matches');
  });

  it('offers to clear everything when nothing matches', async () => {
    await open('#/all?search=nothing&topic=cli');
    expect(text()).toContain('No repository matches');
    await click('Clear search and filters');
    expect(cards()).toHaveLength(3);
    expect(location.hash).toBe('#/all?window=7d');
    expect(field()).toBeNull();
    expect(document.activeElement).toBe(document.querySelector('main'));
  });

  it('adds a single history entry, and only writes the link after a pause', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const replaceState = vi.spyOn(history, 'replaceState');
    await open('#/all');
    const entries = history.length;
    await click('Search');
    await type('alpha');
    expect(cards()).toEqual(['1owner/alpha']);
    expect(replaceState).not.toHaveBeenCalled();
    vi.advanceTimersByTime(300);
    expect(location.hash).toBe('#/all?window=7d&search=alpha');
    expect(replaceState).toHaveBeenCalledTimes(1);

    await enter('');
    expect(field()).not.toBeNull();
    await type('beta');
    vi.advanceTimersByTime(300);
    expect(history.length).toBe(entries + 1);

    await back();
    expect(location.hash).toBe('#/all');
    expect(cards()).toHaveLength(3);
    await forward();
    expect(field()?.value).toBe('beta');
    expect(cards()).toEqual(['2owner/beta']);
  });

  it('keeps what was just typed when a filter is added, and does not write it over another page', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await open('#/all');
    await click('Search');
    await type('alpha');
    await click('Filter by topic: cli');
    expect(location.hash).toBe('#/all?window=7d&search=alpha&topic=cli');
    await back();
    expect(location.hash).toBe('#/all?window=7d&search=alpha');

    await enter('alp');
    await traverse(() => link('Saved').click());
    vi.advanceTimersByTime(300);
    expect(location.hash).toBe('#/saved');
  });
});

describe('filters', () => {
  const chips = () => [...document.querySelectorAll('ul[aria-label="Filters"] li')].map((chip) => chip.textContent);
  const isPressed = (name: string) => button(name)?.getAttribute('aria-pressed');

  it('add up from the badges, a language replacing another, without touching the Profile', async () => {
    const { profile } = userStateStore.getSnapshot().userState;
    await open('#/all');
    expect(isPressed('Filter by topic: cli')).toBe('false');
    await click('Filter by topic: cli');
    expect(cards()).toEqual(['1owner/alpha', '2owner/beta']);
    expect(isPressed('Filter by topic: cli')).toBe('true');
    expect(count()).toBe('2 of 3 repositories, 1 Suspect hidden');

    await click('Filter by language: Go');
    expect(cards()).toEqual(['2owner/beta']);
    expect(chips()).toEqual(['Go', 'cli']);

    await click('Remove cli');
    expect(document.activeElement).toBe(button('Remove Go'));
    await click('Filter by language: Go');
    expect(chips()).toEqual([]);
    expect(cards()).toHaveLength(3);
    expect(userStateStore.getSnapshot().userState.profile).toEqual(profile);
    expect(localStorage.getItem('trends:user-state')).not.toContain('cli');
  });

  it('replace the language of a link', async () => {
    published.push(repository(5, 'polyglot', { language: 'Go', topics: ['web'] }));
    await open('#/all?language=rust&topic=web');
    expect(cards()).toEqual(['3owner/gamma']);
    expect(isPressed('Filter by language: Rust')).toBe('true');
    await click('Clear filters');
    await click('Filter by language: Rust');
    await click('Remove Rust');
    await click('Filter by language: Go');
    expect(location.hash).toBe('#/all?window=7d&language=Go');
  });

  it('are undone and redone by the history', async () => {
    await open('#/all');
    await click('Filter by topic: cli');
    await click('Filter by language: Go');
    await back();
    expect(chips()).toEqual(['cli']);
    await back();
    expect(chips()).toEqual([]);
    await forward();
    expect(chips()).toEqual(['cli']);
  });

  it.each([
    ['saved', saveRepository],
    ['dismissed', dismissRepository],
  ])('are not offered on the %s page, nor is Share', async (route, keep) => {
    userStateStore.update((state) => keep(state, published[0]!));
    await open(`#/${route}`);
    expect(document.querySelector('article')?.textContent).toContain('Rust');
    expect(document.querySelector('[aria-pressed]')).toBeNull();
    expect(button('Share owner/alpha')).toBeUndefined();
  });
});

describe('share', () => {
  const stubNavigator = (properties: object) =>
    vi.stubGlobal('navigator', { userAgent: '', maxTouchPoints: 0, ...properties });
  const toast = () => [...document.querySelectorAll('[role="status"]')].at(-1)?.textContent;
  const writeText = vi.fn<(link: string) => Promise<void>>();

  beforeEach(() => {
    writeText.mockReset().mockResolvedValue();
  });

  it('opens the native sheet with the GitHub link', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    stubNavigator({ share, clipboard: { writeText } });
    await open('#/all');
    await click('Share owner/alpha');
    expect(share).toHaveBeenCalledWith({ title: 'owner/alpha', url: 'https://github.com/owner/alpha' });
    expect(writeText).not.toHaveBeenCalled();
    expect(toast()).toBe('');
  });

  it('says nothing when the user cancels', async () => {
    stubNavigator({
      share: () => Promise.reject(new DOMException('Cancelled', 'AbortError')),
      clipboard: { writeText },
    });
    await open('#/all');
    await click('Share owner/alpha');
    expect(writeText).not.toHaveBeenCalled();
    expect(toast()).toBe('');
  });

  it.each([
    ['there is no sheet', {}],
    ['the sheet fails', { share: () => Promise.reject(new DOMException('No', 'NotAllowedError')) }],
  ])('copies the link and says so when %s', async (_, properties) => {
    stubNavigator({ ...properties, clipboard: { writeText } });
    await open('#/all');
    await click('Share owner/beta');
    expect(writeText).toHaveBeenCalledWith('https://github.com/owner/beta');
    expect(toast()).toBe('Link to owner/beta copied');
  });

  it.each([
    ['is refused', { clipboard: { writeText: () => Promise.reject(new DOMException('No', 'NotAllowedError')) } }],
    ['is not available', { clipboard: undefined }],
  ])('reports a failure when the clipboard %s', async (_, properties) => {
    stubNavigator(properties);
    await open('#/all');
    await click('Share owner/beta');
    expect(toast()).toContain('could not be shared nor copied');
  });

  it('is absent for Suspect repositories only', async () => {
    await open('#/all');
    expect(button('Share owner/gamma')).toBeDefined();
    await click('Show only Suspect');
    expect(cards()).toEqual(['1owner/shady']);
    expect(button('Share owner/shady')).toBeUndefined();
  });

  it('is absent on a past day for a repository that has become Suspect', async () => {
    files[`days/${PAST}.json`] = () =>
      Response.json({ generatedAt: `${PAST}T09:00:00.000Z`, repositories: [repository(3, 'shady')] });
    await open(`#/all?day=${PAST}`);
    expect(cards()).toEqual(['1owner/shady']);
    expect(button('Share owner/shady')).toBeUndefined();
  });

  describe('of the view', () => {
    const address = (hash: string) => `${location.origin}${location.pathname}${hash}`;

    it('shares the view and the window of a plain address', async () => {
      const share = vi.fn().mockResolvedValue(undefined);
      stubNavigator({ share, clipboard: { writeText } });
      await open('#/all');
      await click('Share view');
      expect(share).toHaveBeenCalledWith({ title: 'Trending repositories', url: address('#/all?window=7d') });
    });

    it('shares the search just typed, before the address catches up', async () => {
      const share = vi.fn().mockResolvedValue(undefined);
      stubNavigator({ share, clipboard: { writeText } });
      await open('#/all');
      await click('Search');
      await enter('dai');
      await click('Share view');
      expect(share).toHaveBeenCalledWith({
        title: 'Trending repositories',
        url: address('#/all?window=7d&search=dai'),
      });
    });

    it('shares the past day and the filters on display', async () => {
      const share = vi.fn().mockResolvedValue(undefined);
      files[`days/${PAST}.json`] = () =>
        Response.json({
          generatedAt: `${PAST}T09:00:00.000Z`,
          repositories: [repository(9, 'past', { language: 'Rust', topics: ['cli'] })],
        });
      stubNavigator({ share, clipboard: { writeText } });
      await open(`#/all?day=${PAST}&language=Rust&topic=cli`);
      await act(() => vi.waitFor(() => expect(cards()).toEqual(['1owner/past'])));
      await click('Share view');
      expect(share).toHaveBeenCalledWith({
        title: 'Trending repositories',
        url: address(`#/all?window=7d&day=${PAST}&language=Rust&topic=cli`),
      });
    });

    it('copies the link when there is no sheet', async () => {
      stubNavigator({ clipboard: { writeText } });
      await open('#/all');
      await click('Share view');
      expect(writeText).toHaveBeenCalledWith(address('#/all?window=7d'));
      expect(toast()).toBe('Link to this view copied');
    });

    it('says nothing when the user cancels', async () => {
      stubNavigator({
        share: () => Promise.reject(new DOMException('Cancelled', 'AbortError')),
        clipboard: { writeText },
      });
      await open('#/all');
      await click('Share view');
      expect(writeText).not.toHaveBeenCalled();
      expect(toast()).toBe('');
    });
  });
});

describe('links', () => {
  it('restore the view, and leave the default window of the user alone', async () => {
    published = [repository(1, 'daily', { trends: { '24h': { gain: 30, score: 2 } }, topics: ['cli'] })];
    await open('#/all?window=24h&topic=cli&search=dai');
    expect(selectedTab()).toBe('All');
    expect(selectedWindow()).toBe('24h');
    expect(field()?.value).toBe('dai');
    // Whoever opens a link did not ask for the keyboard.
    expect(document.activeElement).toBe(document.body);
    expect(cards()).toEqual(['1owner/daily']);
    expect(userStateStore.getSnapshot().userState.profile.defaultWindow).toBe('7d');
  });

  it('say everything on display after a change, and nothing personal', async () => {
    userStateStore.update((state) => ({
      ...saveRepository(state, published[1]!),
      profile: { ...state.profile, tastes: { languages: ['Rust'], topics: [] }, defaultWindow: '7d' },
    }));
    await open('#/');
    await click('Filter by topic: cli');
    expect(location.hash).toBe('#/for-you?window=7d&topic=cli');
    await click('All');
    expect(location.hash).toBe('#/all?window=7d&topic=cli');
  });

  it('open a past day without showing the latest one first', async () => {
    let release!: (response: Response) => void;
    files['days/index.json'] = () => new Promise((resolve) => (release = resolve));
    await open(`#/all?day=${PAST}`);
    expect(cards()).toEqual([]);
    expect(text()).toContain('Loading the trending repositories');
    await settle(() => release(Response.json({ days: ['2026-12-27', PAST] })));
    expect(cards()).toEqual(['1owner/past']);

    await click('Back to latest');
    expect(location.hash).toBe('#/all?window=7d');
    await back();
    expect(cards()).toEqual(['1owner/past']);
  });

  it.each([
    ['is not published', () => undefined],
    ['cannot be looked up', () => delete files['days/index.json']],
  ])('show the latest day and say so when the day %s', async (_, prepare) => {
    prepare();
    await open('#/all?day=2020-02-29&topic=cli');
    expect(cards()).toEqual(['1owner/alpha', '2owner/beta']);
    expect(text()).toContain('The ranking of Feb 29, 2020 is not available');

    const entries = history.length;
    await click('Close this notice');
    expect(text()).not.toContain('is not available');
    expect(location.hash).toBe('#/all?window=7d&topic=cli');
    expect(history.length).toBe(entries);
  });

  it('take the day of the latest data for the latest', async () => {
    await open('#/all?day=2026-12-27');
    expect(cards()).toHaveLength(3);
    expect(text()).not.toContain('is not available');
    await click('Filter by topic: web');
    expect(location.hash).toBe('#/all?window=7d&topic=web');
  });

  it('of the navigation bring back what the page showed, with the current default window', async () => {
    await open('#/all');
    expect(link('Trending').getAttribute('href')).toBe('#/');
    await click('Filter by topic: cli');
    await traverse(() => link('Saved').click());
    expect(link('Trending').getAttribute('href')).toBe('#/all?window=7d&topic=cli');
    act(() =>
      userStateStore.update((state) => ({ ...state, profile: { ...state.profile, defaultWindow: '30d' as const } }))
    );
    expect(link('Trending').getAttribute('href')).toBe('#/all?window=30d&topic=cli');
  });
});
