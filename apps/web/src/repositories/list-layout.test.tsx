import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Flag, TrendingRepository } from '@grasdouble/trends_core';
import { createUserState, dismissRepository, exportUserState, saveRepository } from '@grasdouble/trends_core';

import { App } from '../App.tsx';
import { userStateStore } from '../storage/storage.ts';

const SUSPECT: Flag = { level: 'suspect', reasons: ['few-forks', 'few-contributions', 'few-watchers'] };
const CAUTION: Flag = { level: 'caution', reasons: ['few-forks', 'new-owner'] };
const PAST = '2026-12-25';

const repository = (id: number, details: Partial<TrendingRepository> = {}): TrendingRepository => ({
  id,
  fullName: `owner/r${id}`,
  url: `https://github.com/owner/r${id}`,
  description: `About ${id}`,
  language: 'Rust',
  topics: ['cli'],
  stars: 1_000,
  website: 'https://example.com/',
  trends: { '7d': { gain: 1_234, score: 1_000 - id } },
  ...details,
});

let published: TrendingRepository[];
let unmount: () => void;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal('scrollTo', vi.fn());
  published = [repository(1), repository(2, { flag: CAUTION }), repository(3, { flag: SUSPECT })];
  vi.stubGlobal('fetch', (url: string) => {
    const file = url.split('data/')[1];
    if (file === 'trends.json') {
      return Promise.resolve(Response.json({ generatedAt: '2026-12-30T10:00:00.000Z', repositories: published }));
    }
    if (file === 'days/index.json') return Promise.resolve(Response.json({ days: ['2026-12-30', PAST] }));
    if (file === `days/${PAST}.json`) {
      const repositories = [repository(2), repository(1), repository(9, { stars: 300 })].map((entry, index) => ({
        ...entry,
        trends: { '7d': { gain: 90, score: 100 - index } },
      }));
      return Promise.resolve(Response.json({ generatedAt: `${PAST}T10:00:00.000Z`, repositories }));
    }
    return Promise.resolve(new Response('', { status: 404 }));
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
  history.pushState(null, '', hash);
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  unmount = () => {
    act(() => root.unmount());
    container.remove();
  };
  await settle(() => root.render(<App />));
}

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
const items = () => [...document.querySelectorAll('ol > li')];
const text = () => document.querySelector('ol')?.textContent;
const isExpanded = (name: string) => button(`Details of ${name}`)?.getAttribute('aria-expanded');

describe('compact list', () => {
  const showRows = () => localStorage.setItem('trends:list-layout', 'rows');

  it('is off by default, and remembered on the device only', async () => {
    await open('#/all');
    expect(text()).toContain('About 1');
    expect(button('Details of owner/r1')).toBeUndefined();

    await click('Show as compact list');
    expect(document.activeElement).toBe(button('Show as cards'));
    expect(text()).not.toContain('About 1');
    expect(location.hash).toBe('#/all');
    expect(exportUserState(userStateStore.getSnapshot().userState)).not.toContain('rows');

    unmount();
    await open('#/all');
    expect(text()).not.toContain('About 1');
    await click('Show as cards');
    expect(text()).toContain('About 1');
  });

  it('switches for the session when the browser blocks the storage', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    await open('#/all');
    await click('Show as compact list');
    expect(isExpanded('owner/r1')).toBe('false');
  });

  it('tells the essentials in a row, with the level in words', async () => {
    showRows();
    await open('#/all');
    const [first, second] = items();
    expect(first?.querySelector('h2 a')?.getAttribute('href')).toBe('#/repo/owner/r1');
    const github = first?.querySelector<HTMLAnchorElement>('a[aria-label="Open owner/r1 on GitHub"]');
    expect(github?.href).toBe('https://github.com/owner/r1');
    expect(github?.target).toBe('_blank');
    expect(first?.querySelector('h2')?.textContent).toContain('1+1, up 1 rank since Dec 25');
    expect(first?.textContent).toMatch(/Rust.*Trend score .*999\.0/);
    expect(first?.textContent).toContain('+1,234');
    expect(first?.querySelector('[role="img"]')).toBeNull();
    expect(second?.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Caution');
  });

  it('opens a row into the full card and closes it, on the same button', async () => {
    showRows();
    await open('#/all');
    const toggle = button('Details of owner/r1');
    await click('Details of owner/r1');
    expect(button('Details of owner/r1')).toBe(toggle);
    expect(document.activeElement).toBe(toggle);
    expect(isExpanded('owner/r1')).toBe('true');
    expect(isExpanded('owner/r2')).toBe('false');
    expect(text()).toContain('About 1');
    expect(document.querySelector('a[aria-label="Website of owner/r1"]')).not.toBeNull();
    for (const name of ['Share', 'Save', 'Dismiss']) expect(button(`${name} owner/r1`)).toBeDefined();

    await click('Filter by topic: cli');
    expect(isExpanded('owner/r1')).toBe('true');
    await click('Details of owner/r1');
    expect(text()).not.toContain('About 1');
  });

  it('keeps what is hidden for a Suspect repository hidden', async () => {
    showRows();
    await open('#/all');
    expect(items()).toHaveLength(2);
    await click('Show only Suspect');
    expect(items()).toHaveLength(1);
    expect(items()[0]?.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Suspect');
    await click('Details of owner/r3');
    expect(text()).toContain('Suspect: unusual activity compared to stars');
    expect(button('Share owner/r3')).toBeUndefined();
    expect(document.querySelector('a[aria-label^="Website of"]')).toBeNull();
  });

  it('shows more rows on demand, and moves the focus to the next one after Dismiss', async () => {
    published = Array.from({ length: 40 }, (_, index) => repository(index + 1));
    showRows();
    await open('#/all');
    expect(items()).toHaveLength(30);
    await click('Show more');
    expect(items()).toHaveLength(40);
    await click('Details of owner/r1');
    await click('Dismiss owner/r1');
    expect(document.activeElement?.getAttribute('href')).toBe('#/repo/owner/r2');
  });

  it.each([
    ['saved', saveRepository, 'Remove'],
    ['dismissed', dismissRepository, 'Restore'],
  ])('is the same choice on the %s page, without what does not apply', async (route, keep, action) => {
    userStateStore.update((state) => keep(keep(state, repository(8)), repository(1)));
    await open(`#/${route}`);
    await click('Show as compact list');
    expect(items().map((item) => item.querySelector('h2')?.textContent)).toEqual(['owner/r1', 'owner/r8']);
    expect(text()).not.toMatch(/Trend score|gain/);

    await click('Details of owner/r8');
    expect(text()).toContain('No longer in the collected data');
    expect(document.querySelector('a[aria-label^="Website of"]')).toBeNull();
    await click(`${action} owner/r8`);
    expect(items()).toHaveLength(1);
  });

  it.each(['saved', 'dismissed'])('is not offered on an empty %s page', async (route) => {
    await open(`#/${route}`);
    expect(button('Show as compact list')).toBeUndefined();
  });
});

it('gives Suspect and Caution different shapes, in rows and on cards', async () => {
  userStateStore.update((state) => saveRepository(saveRepository(state, published[1]!), published[2]!));
  const shapes = (label: string) =>
    [...document.querySelectorAll(`article [role="img"][aria-label="${label}"] svg`)].map((icon) => icon.innerHTML);
  await open('#/saved');
  const onCards = shapes('Warning');
  expect(new Set(onCards).size).toBe(2);
  await click('Show as compact list');
  expect([...shapes('Suspect'), ...shapes('Caution')]).toEqual(onCards);
});

describe('stars since saved', () => {
  const store = (stars: number, savedOn?: string) =>
    userStateStore.update((state) => saveRepository(state, repository(1, { stars }), savedOn));
  const saved = () => userStateStore.getSnapshot().userState.saved;
  const publishStars = (stars: number) => (published = [repository(1, { stars })]);

  it.each([
    ['a gain', 800, '2026-12-28', 2_000, '+1,200 stars since Dec 28'],
    ['a loss', 1_012, '2026-12-28', 1_000, '-12 stars since Dec 28'],
    ['a single star', 999, '2026-12-28', 1_000, '+1 star since Dec 28'],
    ['no change', 1_000, '2026-12-28', 1_000, 'No new stars since Dec 28'],
    ['another year', 800, '2025-12-28', 1_000, '+200 stars since Dec 28, 2025'],
    ['no date', 800, undefined, 1_000, '+200 stars since you saved it'],
  ])('shows %s, on the card and in the row', async (_, before, savedOn, now, expected) => {
    store(before, savedOn);
    publishStars(now);
    await open('#/saved');
    expect(text()).toContain(expected);
    await click('Show as compact list');
    expect(text()).toContain(expected);
    await click('Details of owner/r1');
    expect(text()).toContain(expected);
  });

  it('is absent for a repository that is not in the data, and keeps the order', async () => {
    store(10, '2026-12-28');
    userStateStore.update((state) => saveRepository(state, repository(8), '2026-12-29'));
    publishStars(5_000);
    await open('#/saved');
    expect(items().map((item) => item.querySelector('h2 a')?.textContent?.split(' ')[0])).toEqual([
      'owner/r8',
      'owner/r1',
    ]);
    expect(items()[0]?.textContent).not.toContain('since');
  });

  it('records the day, in the time zone of the user', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 30, 23, 59) });
    await open('#/all');
    await click('Save owner/r1');
    expect(saved()).toMatchObject([{ id: 1, stars: 1_000, savedOn: '2026-12-30' }]);
  });

  it('counts from the past day whose stars were saved', async () => {
    await open(`#/all?day=${PAST}`);
    await click('Save owner/r9');
    await click('Save owner/r1');
    const [current, past] = saved();
    expect(current?.savedOn).not.toBe(PAST);
    expect(past).toMatchObject({ stars: 300, savedOn: PAST });
  });

  it('keeps the stars, the date and the order after Undo, from either page', async () => {
    store(100, '2026-12-01');
    userStateStore.update((state) => saveRepository(state, repository(8), '2026-12-02'));
    const before = saved();
    await open('#/all');
    await click('Saved: remove owner/r1');
    expect(saved()).toHaveLength(1);
    await click('Undo');
    expect(saved()).toEqual(before);

    unmount();
    await open('#/saved');
    await click('Remove owner/r1');
    await click('Undo');
    expect(saved()).toEqual(before);
  });

  it('reads what was stored before the date existed', async () => {
    const old = exportUserState(saveRepository(createUserState(), repository(1, { stars: 400 })));
    expect(old).not.toContain('savedOn');
    localStorage.setItem('trends:user-state', old);
    userStateStore.sync();
    await open('#/saved');
    expect(text()).toContain('+600 stars since you saved it');
  });
});
