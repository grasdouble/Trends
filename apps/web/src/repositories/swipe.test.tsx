import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { TrendingRepository } from '@grasdouble/trends_core';
import { createUserState, dismissRepository, exportUserState, saveRepository } from '@grasdouble/trends_core';

import { App } from '../App.tsx';
import { userStateStore } from '../storage/storage.ts';

const PAST = '2026-12-25';
/** 30% of it is the threshold: 105, after the first 10 pixels. */
const WIDTH = 350;

const repository = (id: number, stars = 1_000): TrendingRepository => ({
  id,
  fullName: `owner/r${id}`,
  url: `https://github.com/owner/r${id}`,
  description: `About ${id}`,
  language: 'Rust',
  topics: ['cli'],
  stars,
  trends: { '7d': { gain: 1_234, score: 1_000 - id } },
});

let published: TrendingRepository[];
let unmount: () => void;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('innerWidth', 390);
  published = [1, 2, 3, 4, 5].map((id) => repository(id));
  // Not in jsdom.
  HTMLElement.prototype.setPointerCapture = vi.fn();
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 0, WIDTH, 52));
  vi.stubGlobal('fetch', (url: string) => {
    const file = url.split('data/')[1];
    if (file === 'trends.json') {
      return Promise.resolve(Response.json({ generatedAt: '2026-12-30T10:00:00.000Z', repositories: published }));
    }
    if (file === 'days/index.json') return Promise.resolve(Response.json({ days: ['2026-12-30', PAST] }));
    if (file === `days/${PAST}.json`) {
      return Promise.resolve(
        Response.json({ generatedAt: `${PAST}T10:00:00.000Z`, repositories: [repository(99, 300)] })
      );
    }
    return Promise.resolve(new Response('', { status: 404 }));
  });
  localStorage.clear();
  localStorage.setItem('trends:list-layout', 'rows');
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

async function open(hash = '#/all') {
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
  )!;
const link = (id: number) => document.querySelector<HTMLElement>(`h2 a[href="${repository(id).url}"]`)!;
const names = () =>
  [...document.querySelectorAll('ol > li h2 a')].map((a) => a.getAttribute('href')?.split('/').at(-1));
const toast = () => [...document.querySelectorAll('[role="status"]')].at(-1)?.textContent;
const stored = () => {
  const { saved, dismissed } = userStateStore.getSnapshot().userState;
  return { saved: saved.map(({ id }) => id), dismissed: dismissed.map(({ id }) => id) };
};
const surface = (id: number) => link(id).closest('article')!.parentElement!;
const feedback = (id: number) => surface(id).parentElement!.querySelector(':scope > [aria-hidden]')?.textContent;

type Point = [x: number, y: number];
const START: Point = [180, 300];

const fire = (target: Element, type: string, [x, y]: Point, init: PointerEventInit = {}) =>
  settle(
    () =>
      void target.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          pointerType: 'touch',
          isPrimary: true,
          clientX: x,
          clientY: y,
          ...init,
        })
      )
  );

/** Goes down at the first point and through the others, without going up. */
async function drag(target: Element, points: Point[], init?: PointerEventInit) {
  const [first, ...rest] = points;
  await fire(target, 'pointerdown', first!, init);
  for (const point of rest) await fire(target, 'pointermove', point, init);
}

async function swipe(target: Element, points: Point[], init?: PointerEventInit) {
  await drag(target, points, init);
  // Without capture nor DOM changes, that is the element that went down.
  await fire(target.isConnected ? target : document.body, 'pointerup', points.at(-1)!, init);
}

const by = (x: number, y = 0): Point[] => [START, [START[0] + x / 2, START[1] + y / 2], [START[0] + x, START[1] + y]];
const NOTHING = { saved: [], dismissed: [] };

describe('swipe', () => {
  it.each(['rows', 'cards'])('saves to the right and dismisses to the left, on %s', async (layout) => {
    localStorage.setItem('trends:list-layout', layout);
    await open();
    await swipe(link(2), by(120));
    expect(stored()).toEqual({ saved: [2], dismissed: [] });
    expect(toast()).toBe('Saved owner/r2Undo');
    expect(names()).toContain('r2');

    await swipe(link(1), by(-120));
    expect(stored()).toEqual({ saved: [2], dismissed: [1] });
    expect(toast()).toBe('Dismissed owner/r1Undo');
    expect(names()).not.toContain('r1');
  });

  it('works on For you and with a pen', async () => {
    userStateStore.update((state) => ({
      ...state,
      profile: { ...state.profile, tastes: { languages: ['Rust'], topics: [] } },
    }));
    await open('#/for-you');
    await swipe(link(1), by(-120), { pointerType: 'pen' });
    expect(stored().dismissed).toEqual([1]);
  });

  it('saves the stars of the past day on display, with its date', async () => {
    await open(`#/all?day=${PAST}`);
    await swipe(link(99), by(120));
    expect(userStateStore.getSnapshot().userState.saved).toMatchObject([{ id: 99, stars: 300, savedOn: PAST }]);
  });

  it.each<[string, Point[], PointerEventInit?]>([
    ['a mouse drag', by(200), { pointerType: 'mouse' }],
    ['a movement short of the threshold', by(-114)],
    ['a mostly vertical movement', by(-120, 100)],
    ['a vertical start that turns sideways', [START, [180, 330], [20, 330]]],
    ['a sideways start that ends mostly vertical', [START, [220, 300], [320, 480]]],
    ['a swipe that comes back', [START, [320, 300], [185, 300]]],
    [
      'a start near the left edge',
      [
        [31, 300],
        [100, 300],
        [250, 300],
      ],
    ],
    [
      'a start near the right edge',
      [
        [359, 300],
        [280, 300],
        [100, 300],
      ],
    ],
    ['a second finger alone', by(200), { isPrimary: false, pointerId: 2 }],
  ])('ignores %s', async (_, points, init) => {
    await open();
    await swipe(link(1), points, init);
    expect(stored()).toEqual(NOTHING);
    expect(surface(1).style.transform).toBe('');
    expect(toast()).toBe('');
  });

  it('acts from the threshold on', async () => {
    await open();
    await swipe(link(1), by(-115));
    expect(stored().dismissed).toEqual([1]);
  });

  it.each([
    ['the browser takes the gesture over', 'pointercancel', {}],
    ['another finger comes down', 'pointerdown', { pointerId: 2, isPrimary: false }],
  ])('comes back and does nothing when %s', async (_, type, init) => {
    await open();
    await drag(link(1), by(-150));
    expect(surface(1).style.transform).toBe('translateX(-140px)');
    await fire(document.body, type, START, init);
    expect(surface(1).style.transform).toBe('');
    await fire(link(1), 'pointermove', [20, 300]);
    await fire(link(1), 'pointerup', [20, 300]);
    expect(surface(1).style.transform).toBe('');
    expect(stored()).toEqual(NOTHING);
  });

  it('tells what the release will do', async () => {
    await open();
    await drag(link(1), by(60));
    expect(feedback(1)).toBe('Save');
    await fire(link(1), 'pointermove', [100, 300]);
    expect(feedback(1)).toBe('Dismiss');
  });

  it('changes nothing to the right on a saved repository, and still dismisses it to the left', async () => {
    userStateStore.update((state) => saveRepository(state, repository(1, 5), '2026-12-01'));
    const before = userStateStore.getSnapshot().userState.saved;
    await open();
    await drag(link(1), by(200));
    expect(feedback(1)).toBe('Saved');
    await fire(link(1), 'pointerup', [380, 300]);
    expect(userStateStore.getSnapshot().userState.saved).toEqual(before);
    expect(toast()).toBe('');

    await swipe(link(1), by(-120));
    expect(stored()).toEqual({ saved: [1], dismissed: [1] });
  });

  it('shows nothing of the other action when it comes back to its start', async () => {
    await open();
    await drag(link(1), [START, [260, 300], [185, 300]]);
    expect(surface(1).style.transform).toBe('translateX(0px)');
    expect(feedback(1)).toBe('Save');
    // As far to the left as without the detour.
    await fire(link(1), 'pointermove', [START[0] - 114, 300]);
    await fire(link(1), 'pointerup', [START[0] - 114, 300]);
    expect(stored()).toEqual(NOTHING);
  });

  describe('and taps', () => {
    const toggle = () => button('Details of owner/r1');
    const isOpen = () => toggle().getAttribute('aria-expanded') === 'true';
    /** `detail` is 0 for the keyboard. */
    const click = (detail: number) =>
      settle(() => void toggle().dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail })));

    it('never taps too, but leaves the next tap alone', async () => {
      await open();
      await swipe(toggle(), by(30));
      await click(1);
      expect(isOpen()).toBe(false);
      await fire(toggle(), 'pointerdown', START);
      await fire(toggle(), 'pointerup', START);
      await click(1);
      expect(isOpen()).toBe(true);
    });

    it('leaves the keyboard alone', async () => {
      await open();
      await swipe(toggle(), by(30));
      await click(0);
      expect(isOpen()).toBe(true);
    });

    it('does not tap when it is lifted after another finger stopped it', async () => {
      await open();
      await drag(toggle(), by(30), { pointerType: 'pen' });
      await fire(document.body, 'pointerdown', START, { pointerId: 2, isPrimary: false });
      await fire(toggle(), 'pointerup', START, { pointerType: 'pen' });
      await click(1);
      expect(isOpen()).toBe(false);
    });
  });

  it.each(['saved', 'dismissed'])('is not on the %s page', async (route) => {
    userStateStore.update((state) => dismissRepository(saveRepository(state, repository(1)), repository(1)));
    await open(`#/${route}`);
    await swipe(link(1), by(150));
    await swipe(link(1), by(-150));
    expect(stored()).toEqual({ saved: [1], dismissed: [1] });
  });

  it('keeps the list paged, and only moves the focus when it was in the dismissed repository', async () => {
    published = Array.from({ length: 40 }, (_, index) => repository(index + 1));
    await open();
    await settle(() => button('Show more').click());
    link(2).focus();
    await swipe(link(1), by(-120));
    expect(names()).toHaveLength(39);
    expect(document.activeElement).toBe(link(2));
    await swipe(link(2), by(-120));
    expect(names()).toHaveLength(38);
    expect(document.activeElement).toBe(link(3));
  });
});

describe('undo of a swipe', () => {
  const undo = () => settle(() => button('Undo').click());

  it('puts a dismissed repository back at its rank, and keeps what changed since', async () => {
    userStateStore.update((state) => saveRepository(dismissRepository(state, repository(30)), repository(2)));
    await open();
    const before = names();
    await swipe(link(2), by(-120));
    expect(names()).not.toEqual(before);
    await settle(() => userStateStore.update((state) => dismissRepository(state, repository(5))));
    await undo();
    expect(stored()).toEqual({ saved: [2], dismissed: [5, 30] });
    expect(names()).toEqual(['r1', 'r2', 'r3', 'r4']);
  });

  it('takes a save back, and keeps what changed since', async () => {
    userStateStore.update((state) => saveRepository(state, repository(7)));
    await open();
    await swipe(link(1), by(120));
    await settle(() => userStateStore.update((state) => saveRepository(state, repository(8))));
    await undo();
    expect(stored()).toEqual({ saved: [8, 7], dismissed: [] });
  });

  it.each([
    ['saved', 120, saveRepository],
    ['dismissed', -120, dismissRepository],
  ] as const)('is not offered for what another tab has just %s', async (list, distance, change) => {
    await open();
    // Before its storage event.
    localStorage.setItem('trends:user-state', exportUserState(change(createUserState(), repository(1))));
    await swipe(link(1), by(distance));
    expect(toast()).toBe('');
    expect(stored()[list]).toEqual([1]);
  });
});
