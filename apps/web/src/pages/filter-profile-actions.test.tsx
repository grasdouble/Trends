import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Profile, TrendingRepository } from '@grasdouble/trends_core';
import { addCriterion, createUserState, dismissRepository } from '@grasdouble/trends_core';

import { App } from '../App.tsx';
import { updateProfile, userStateStore } from '../storage/storage.ts';

const repository = (id: number, language: string, topics: string[]): TrendingRepository => ({
  id,
  fullName: `owner/r${id}`,
  url: `https://github.com/owner/r${id}`,
  description: null,
  language,
  topics,
  stars: 1_000,
  trends: { '7d': { gain: 100, score: 100 - id } },
});

let unmount: () => void;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal('scrollTo', vi.fn());
  const repositories = [repository(1, 'Rust', ['cli', 'tui']), repository(2, 'Go', ['cli']), repository(3, 'Go', [])];
  vi.stubGlobal('fetch', (url: string) =>
    Promise.resolve(
      url.endsWith('data/trends.json')
        ? Response.json({ generatedAt: '2026-12-27T10:00:00.000Z', repositories })
        : new Response('', { status: 404 })
    )
  );
  localStorage.clear();
  userStateStore.replace(createUserState());
});

afterEach(() => {
  unmount();
  vi.useRealTimers();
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
const goTo = (name: string) =>
  act(
    () =>
      new Promise<void>((resolve) => {
        window.addEventListener('hashchange', () => resolve(), { once: true });
        [...document.querySelectorAll('nav a')]
          .find((link) => link.textContent === name)
          ?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      })
  );
const press = (key: string) =>
  settle(() => document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })));

const chip = (value: string) => `${value}: tastes and exclusions`;
const menu = () => [...document.querySelectorAll('[role="menuitem"]')].map(({ textContent }) => textContent);
const chips = () => [...document.querySelectorAll('ul[aria-label="Filters"] li')].map(({ textContent }) => textContent);
const selectedTab = () => document.querySelector('[role="tab"][aria-selected="true"]')?.textContent;
const names = () => [...document.querySelectorAll('article h2 a')].map((link) => link.textContent.split(' ')[0]);
const profile = () => userStateStore.getSnapshot().userState.profile;
const toast = () => [...document.querySelectorAll('[role="status"]')].at(-1);
const setCriterion = (group: 'tastes' | 'exclusions', kind: 'languages' | 'topics', value: string) =>
  updateProfile((current: Profile) => addCriterion(current, group, { kind, value }));

describe('menu of an active filter', () => {
  it('works with the keyboard and gives the focus back', async () => {
    await open('#/all?topic=cli');
    button(chip('cli'))?.focus();
    await press('ArrowDown');
    expect(menu()).toEqual(['Add to my tastes', 'Exclude']);
    expect(button(chip('cli'))?.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(button('Add to my tastes'));
    await press('ArrowUp');
    expect(document.activeElement).toBe(button('Exclude'));
    await press('ArrowDown');
    expect(document.activeElement).toBe(button('Add to my tastes'));
    await press('Escape');
    expect(menu()).toEqual([]);
    expect(document.activeElement).toBe(button(chip('cli')));
  });

  it('closes when the user goes elsewhere', async () => {
    await open('#/all?topic=cli');
    await click(chip('cli'));
    await settle(() => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })));
    expect(menu()).toEqual([]);
    await click(chip('cli'));
    await settle(() => button('Remove cli')?.focus());
    expect(menu()).toEqual([]);
  });

  it('leaves the removal of the filter to its cross', async () => {
    await open('#/all?topic=cli');
    await click('Remove cli');
    expect(chips()).toEqual([]);
    expect(profile()).toEqual(createUserState().profile);
  });
});

describe('tastes', () => {
  it.each(['#/?topic=cli', '#/all?topic=cli'])('gain a first one from %s without changing the view', async (hash) => {
    await open(hash);
    const entries = history.length;
    expect(selectedTab()).toBe('All');
    await click(chip('cli'));
    await click('Add to my tastes');
    expect(profile().tastes).toEqual({ languages: [], topics: ['cli'] });
    expect(selectedTab()).toBe('All');
    expect(names()).toEqual(['owner/r1', 'owner/r2']);
    expect(chips()).toEqual(['cli']);
    expect(history.length).toBe(entries);
    expect(document.activeElement).toBe(button(chip('cli')));
    expect(toast()?.textContent).toBe('Added cli to your tastes');
  });

  it('lose the last one without changing the view', async () => {
    setCriterion('tastes', 'topics', 'cli');
    await open('#/?topic=cli');
    expect(selectedTab()).toBe('For you');
    await click(chip('cli'));
    expect(menu()).toEqual(['Remove from my tastes', 'Exclude']);
    await click('Remove from my tastes');
    expect(profile().tastes.topics).toEqual([]);
    expect(selectedTab()).toBe('For you');
  });

  it('take the spelling of the data, whatever the link says', async () => {
    await open('#/all?language=rust&topic=CLI');
    await click(chip('rust'));
    await click('Add to my tastes');
    await click(chip('CLI'));
    await click('Add to my tastes');
    expect(profile().tastes).toEqual({ languages: ['Rust'], topics: ['cli'] });
    await click(chip('rust'));
    expect(menu()).toContain('Remove from my tastes');
  });
});

describe('exclusion', () => {
  it('also removes the filter and the taste, and Undo brings all three back', async () => {
    setCriterion('tastes', 'languages', 'Go');
    await open('#/?language=go&topic=cli');
    expect(selectedTab()).toBe('For you');
    await click(chip('go'));
    await click('Exclude');
    expect(profile()).toMatchObject({ tastes: { languages: [] }, exclusions: { languages: ['Go'] } });
    expect(chips()).toEqual(['cli']);
    expect(selectedTab()).toBe('For you');
    expect(toast()?.textContent).toContain('Excluded Go');

    await click('Undo');
    expect(profile()).toMatchObject({ tastes: { languages: ['Go'] }, exclusions: { languages: [] } });
    expect(chips()).toEqual(['go', 'cli']);
    expect(selectedTab()).toBe('For you');
    expect(names()).toEqual(['owner/r2']);
  });

  it('is undone without losing what changed since', async () => {
    await open('#/all?topic=cli');
    await click(chip('cli'));
    await click('Exclude');
    expect(names()).toEqual(['owner/r3']);

    await click('Filter by language: Go');
    await click('For you');
    await settle(() => {
      setCriterion('tastes', 'languages', 'Go');
      setCriterion('exclusions', 'topics', 'web');
      userStateStore.update((state) => dismissRepository(state, repository(3, 'Go', [])));
    });
    await click('Undo');
    expect(chips()).toEqual(['Go', 'cli']);
    expect(selectedTab()).toBe('For you');
    expect(names()).toEqual(['owner/r2']);
    expect(profile()).toMatchObject({
      tastes: { languages: ['Go'], topics: [] },
      exclusions: { languages: [], topics: ['web'] },
    });
    expect(userStateStore.getSnapshot().userState.dismissed).toHaveLength(1);
  });

  it('leaves the language picked since in place', async () => {
    await open('#/all?language=Rust');
    await click(chip('Rust'));
    await click('Exclude');
    await click('Filter by language: Go');
    await click('Undo');
    expect(profile().exclusions.languages).toEqual([]);
    expect(chips()).toEqual(['Go']);
  });

  it('is undone from another page, which the user stays on', async () => {
    await open('#/all?topic=tui');
    await click(chip('tui'));
    await click('Exclude');
    await goTo('Saved');
    await click('Undo');
    expect(location.hash).toBe('#/saved');
    expect(profile().exclusions.topics).toEqual([]);
    await goTo('Trending');
    expect(chips()).toEqual(['tui']);
    expect(names()).toEqual(['owner/r1']);
  });

  it('can be stopped when a link holds an excluded filter', async () => {
    setCriterion('exclusions', 'topics', 'CLI');
    await open('#/all?topic=cli');
    expect(names()).toEqual([]);
    await click(chip('cli'));
    expect(menu()).toEqual(['Stop excluding']);
    await click('Stop excluding');
    expect(profile().exclusions.topics).toEqual([]);
    expect(names()).toEqual(['owner/r1', 'owner/r2']);
  });

  it('gives the focus to Undo, whose message lasts and waits for a keyboard user', async () => {
    await open('#/all?topic=cli');
    await click(chip('cli'));
    await click('Exclude');
    const undo = button('Undo');
    expect(document.activeElement).toBe(undo);
    expect(document.getElementById(undo?.getAttribute('aria-describedby') ?? '')?.textContent).toContain(
      'Excluded cli'
    );

    const query = vi.spyOn(toast()!, 'querySelector').mockReturnValue(undo!);
    act(() => void vi.advanceTimersByTime(60_000));
    expect(button('Undo')).toBe(undo);

    query.mockReturnValue(null);
    act(() => void vi.advanceTimersByTime(20_000));
    expect(button('Undo')).toBeUndefined();
    expect(document.activeElement).toBe(document.querySelector('main'));
  });

  it('keeps its message for 20 seconds at least', async () => {
    await open('#/all?topic=cli');
    await click(chip('cli'));
    await click('Exclude');
    act(() => void vi.advanceTimersByTime(19_000));
    expect(button('Undo')).toBeDefined();
  });
});
