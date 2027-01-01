import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Flag, TrendingRepository } from '@grasdouble/trends_core';
import { createUserState } from '@grasdouble/trends_core';

import { App } from '../App.tsx';
import { userStateStore } from '../storage/storage.ts';
import { travel } from './travel.ts';

const README_HTML = `<div id="readme" data-path="README.md"><article>
  <p><a href="https://example.com/">Get it</a> <a href="#usage">Usage</a></p>
  <pre><code>a long line</code></pre>
  <h2 id="user-content-usage">Usage</h2>
</article></div>`;

const FLAGS: Record<number, Flag> = {
  2: { level: 'caution', reasons: ['few-forks', 'new-owner'] },
  3: { level: 'suspect', reasons: ['few-forks', 'few-contributions', 'few-watchers'] },
};

const repository = (id: number): TrendingRepository => ({
  id,
  fullName: `owner/r${id}`,
  url: `https://github.com/owner/r${id}`,
  description: null,
  language: null,
  topics: ['cli'],
  stars: 1_000,
  trends: { '7d': { gain: 100, score: 10 - id } },
  dailyStars: [1, 0, 2],
  ...(FLAGS[id] && { flag: FLAGS[id] }),
});

let unmount: () => void;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('innerWidth', 390);
  // Not implemented by jsdom.
  let previousFocus: Element | null = null;
  HTMLDialogElement.prototype.showModal = function () {
    previousFocus = document.activeElement;
    this.open = true;
    this.querySelector('button')!.focus();
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    if (previousFocus instanceof HTMLElement && previousFocus !== document.body) previousFocus.focus();
    else (document.activeElement as HTMLElement | null)?.blur();
  };
  HTMLElement.prototype.scrollIntoView = vi.fn();
  HTMLElement.prototype.hidePopover = vi.fn();
  HTMLElement.prototype.setPointerCapture = vi.fn();
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 390, 800));
  vi.stubGlobal('fetch', (url: string) => {
    if (url.includes('api.github.com')) return Promise.resolve(new Response(README_HTML));
    if (!url.endsWith('data/trends.json')) return Promise.resolve(new Response('', { status: 404 }));
    return Promise.resolve(
      Response.json({ generatedAt: '2026-12-30T10:00:00.000Z', repositories: [1, 2, 3, 4].map(repository) })
    );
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

async function render() {
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  unmount = () => {
    act(() => root.unmount());
    container.remove();
  };
  await settle(() => root.render(<App />));
}

/** The page before the list stands for whatever the user came from. */
async function open(hash = '#/all') {
  history.pushState('before', '', '#/settings');
  history.pushState(null, '', hash);
  await render();
}

const dialog = () => document.querySelector('dialog');
const button = (name: string) =>
  [...document.querySelectorAll('button')].find(
    (element) => (element.getAttribute('aria-label') ?? element.textContent) === name
  )!;
const link = (id: number) => document.querySelector<HTMLElement>(`main h2 a[href="#/repo/owner/r${id}"]`)!;
const openPage = (id = 1) => settle(() => link(id).click());
async function openReadme() {
  await openPage();
  await settle(() => button('Show README').click());
}
const back = () => travel(() => history.back());

const CLOSINGS: [string, () => void][] = [
  ['the button', () => button('Close').click()],
  ['Escape', () => dialog()!.dispatchEvent(new Event('cancel', { cancelable: true }))],
  ['the backdrop', () => dialog()!.click()],
];

describe('history of a repository page', () => {
  it('closes on Back, which gives the list its address back and then leaves as before', async () => {
    await open('#/all?search=owner');
    await openPage();
    expect(dialog()).not.toBeNull();
    expect(location.hash).toBe('#/repo/owner/r1');
    expect(document.title).toBe('owner/r1 · Trends');
    await back();
    expect(dialog()).toBeNull();
    expect(location.hash).toBe('#/all?search=owner');
    expect(document.title).toBe('Trends');
    await back();
    expect(history.state).toBe('before');
  });

  it.each(CLOSINGS)('leaves nothing behind when closed with %s, again and again', async (_, close) => {
    await open();
    for (let time = 0; time < 3; time++) {
      await openPage();
      await travel(close);
      expect(dialog()).toBeNull();
    }
    expect(location.hash).toBe('#/all');
    await back();
    expect(history.state).toBe('before');
  });

  it('goes back only once when closed twice in a row', async () => {
    await open();
    await openPage();
    await travel(() => {
      button('Close').click();
      button('Close').click();
    });
    expect(dialog()).toBeNull();
    expect(location.hash).toBe('#/all');
  });

  it('opens the page again on Forward, over the same list', async () => {
    await open('#/all?search=owner');
    await openPage();
    await back();
    await travel(() => history.forward());
    expect(dialog()?.textContent).toContain('owner/r1');
    await travel(() => button('Close').click());
    expect(location.hash).toBe('#/all?search=owner');
  });

  it('stays open after a reload, over the same list', async () => {
    await open('#/all?search=owner');
    await openPage();
    unmount();
    await render();
    expect(dialog()?.textContent).toContain('owner/r1');
    await travel(() => button('Close').click());
    expect(location.hash).toBe('#/all?search=owner');
    await back();
    expect(history.state).toBe('before');
  });

  it('closes when the address changes to another page', async () => {
    await open();
    await openPage();
    await travel(() => (location.hash = '#/saved'));
    expect(dialog()).toBeNull();
    expect(document.title).toBe('Saved · Trends');
  });

  it.each([
    ['closed', () => button('Close').click()],
    ['left with Back', () => history.back()],
  ])('is over the default list for a link, which it shows once %s', async (_, leave) => {
    await open('#/repo/owner/r1');
    expect(dialog()?.textContent).toContain('owner/r1');
    expect(link(2)).not.toBeNull();
    expect(location.hash).toBe('#/repo/owner/r1');
    await travel(leave);
    expect(dialog()).toBeNull();
    expect(location.hash).toBe('#/');
    expect(document.activeElement).toBe(document.querySelector('main'));
    await back();
    expect(history.state).toBe('before');
  });

  it('goes back through similar repositories one by one, but closes all of them at once', async () => {
    const similar = (id: number) =>
      settle(() => dialog()!.querySelector<HTMLElement>(`a[href="#/repo/owner/r${id}"]`)!.click());
    const title = () => dialog()?.querySelector('h2')?.textContent;
    await open('#/all?search=owner');
    await openPage(1);
    await similar(2);
    expect(title()).toBe('owner/r2');
    await similar(4);
    expect(title()).toBe('owner/r4');
    await back();
    expect(title()).toBe('owner/r2');
    await back();
    expect(title()).toBe('owner/r1');
    await similar(4);
    await similar(2);
    await travel(() => button('Close').click());
    expect(dialog()).toBeNull();
    expect(location.hash).toBe('#/all?search=owner');
    expect(document.activeElement).toBe(link(1));
    await back();
    expect(history.state).toBe('before');
  });

  it('keeps the list, its filters and its focus', async () => {
    vi.mocked(scrollTo).mockClear();
    await open('#/all?window=7d&search=owner');
    const list = document.querySelector('ol');
    await openPage(2);
    await back();
    expect(document.querySelector('ol')).toBe(list);
    expect(document.activeElement).toBe(link(2));
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('leaves a click with a modifier key to the browser', async () => {
    await open();
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true });
    // jsdom would follow the link in the same tab.
    window.addEventListener('click', (event) => event.preventDefault(), { once: true });
    let isPrevented: boolean | undefined;
    document.addEventListener('click', (event) => (isPrevented = event.defaultPrevented), { once: true });
    await settle(() => void link(1).dispatchEvent(click));
    expect(isPrevented).toBe(false);
    expect(dialog()).toBeNull();
  });

  it('keeps a search being typed, and its single history entry', async () => {
    await open();
    const type = (value: string) =>
      settle(() => {
        const input = document.querySelector<HTMLInputElement>('input[type="search"]')!;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    await settle(() => button('Search').click());
    await type('o');
    await type('owner/r1');
    // Before the pause that writes the address.
    await openPage();
    await back();
    expect(location.hash).toBe('#/all?window=7d&search=owner%2Fr1');
    await type('');
    await type('owner');
    await back();
    expect(location.hash).toBe('#/all');
    await back();
    expect(history.state).toBe('before');
  });

  it('is not changed by the links to the sections of the README', async () => {
    const scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    await open();
    await openReadme();
    const { length } = history;
    await settle(() => dialog()!.querySelector<HTMLElement>('a[data-section]')!.click());
    expect(scrollIntoView).toHaveBeenCalledOnce();
    expect(history.length).toBe(length);
    expect(location.hash).toBe('#/repo/owner/r1');
    await back();
    expect(dialog()).toBeNull();
  });
});

describe('history of How it works', () => {
  const dialogs = () => [...document.querySelectorAll('dialog')];
  const titles = () => dialogs().map((element) => element.querySelector('h2')?.textContent);
  const why = (within: ParentNode) =>
    settle(() => within.querySelector<HTMLElement>('a[href="#/how-it-works?section=unusual-activity"]')!.click());
  const close = (element: Element) => element.querySelector<HTMLElement>('button[aria-label="Close"]')!.click();
  const leave: [string, () => void][] = [
    ['Back', () => history.back()],
    ['the button', () => close(dialogs().at(-1)!)],
    [
      'Escape',
      () =>
        dialogs()
          .at(-1)!
          .dispatchEvent(new Event('cancel', { cancelable: true })),
    ],
  ];

  it.each(leave)('opens at the levels from a card, whose list comes back with %s', async (_, act) => {
    vi.mocked(scrollTo).mockClear();
    await open('#/all?window=7d&search=owner');
    const list = document.querySelector('ol');
    const card = link(2).closest('article')!;
    await why(card);
    expect(titles()).toEqual(['How it works']);
    expect(document.title).toBe('How it works · Trends');
    expect(document.activeElement?.querySelector('h3')?.textContent).toBe('Suspect and Caution');
    await travel(act);
    expect(dialogs()).toEqual([]);
    expect(location.hash).toBe('#/all?window=7d&search=owner');
    expect(document.querySelector('ol')).toBe(list);
    expect(document.activeElement).toBe(card.querySelector('button[popovertarget]'));
    expect(scrollTo).not.toHaveBeenCalled();
    await back();
    expect(history.state).toBe('before');
  });

  it.each(leave)('gives the repository page it was opened from back as it was with %s', async (_, act) => {
    await open('#/all?search=owner');
    await openPage(2);
    await settle(() => button('Show README').click());
    const page = dialog()!;
    await why(page);
    expect(titles()).toEqual(['owner/r2', 'How it works']);
    await travel(act);
    expect(dialogs()).toEqual([page]);
    expect(page.textContent).toContain('Get it');
    expect(location.hash).toBe('#/repo/owner/r2');
    await travel(() => close(page));
    expect(location.hash).toBe('#/all?search=owner');
    await back();
    expect(history.state).toBe('before');
  });

  it('stays over the same repository page after a reload', async () => {
    await open('#/all?search=owner');
    await openPage(2);
    await why(dialog()!);
    unmount();
    await render();
    expect(titles()).toEqual(['owner/r2', 'How it works']);
    await back();
    expect(titles()).toEqual(['owner/r2']);
    await back();
    expect(location.hash).toBe('#/all?search=owner');
  });

  it('is over the default list for a link', async () => {
    await open('#/how-it-works?section=emerging');
    expect(titles()).toEqual(['How it works']);
    await travel(() => close(dialog()!));
    expect(location.hash).toBe('#/');
    expect(link(1)).not.toBeNull();
    await back();
    expect(history.state).toBe('before');
  });

  it('is left at once after moving through its contents', async () => {
    await open('#/settings');
    await settle(() => document.querySelector<HTMLElement>('main a[href="#/how-it-works"]')!.click());
    for (const section of ['trend-score', 'emerging']) {
      await settle(() =>
        dialog()!.querySelector<HTMLElement>(`nav a[href="#/how-it-works?section=${section}"]`)!.click()
      );
      expect(location.hash).toBe(`#/how-it-works?section=${section}`);
    }
    await back();
    expect(dialog()).toBeNull();
    expect(location.hash).toBe('#/settings');
  });
});

type Point = [x: number, y: number];
const START: Point = [100, 300];

const fire = (target: Element, type: string, [x, y]: Point, init: PointerEventInit = {}) =>
  // Going up can close, hence go back.
  (type === 'pointerup' ? travel : settle)(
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

async function drag(target: Element, points: Point[], init?: PointerEventInit) {
  const [first, ...rest] = points;
  await fire(target, 'pointerdown', first!, init);
  for (const point of rest) await fire(target, 'pointermove', point, init);
}

async function swipe(target: Element, points: Point[], init?: PointerEventInit) {
  await drag(target, points, init);
  await fire(target, 'pointerup', points.at(-1)!, init);
}

const by = (x: number, y = 0): Point[] => [START, [START[0] + x / 2, START[1] + y / 2], [START[0] + x, START[1] + y]];

describe('swipe on a repository page', () => {
  it('leaves the star chart to the finger that goes through its days', async () => {
    await open();
    await openPage();
    const chart = dialog()!.querySelector('[role="slider"]')!;
    await swipe(chart, by(200), { buttons: 1 });
    expect(dialog()).not.toBeNull();
    expect(dialog()!.style.transform).toBe('');
    expect(chart.getAttribute('aria-valuetext')).toBe('Dec 29, 2026: 2 new stars');
  });

  const text = () => dialog()!.querySelector('article p')!;
  const code = () => dialog()!.querySelector('code')!;
  /** Gives the code block something to scroll. */
  const scrollCode = (scrollLeft: number, direction = 'ltr') => {
    const block = code().parentElement!;
    block.style.overflowX = 'auto';
    block.style.direction = direction;
    Object.defineProperties(block, {
      scrollWidth: { value: 900 },
      clientWidth: { value: 300 },
      scrollLeft: { value: scrollLeft },
    });
  };

  it.each(['touch', 'pen'])('to the right follows the %s and closes it, history included', async (pointerType) => {
    await open();
    await openReadme();
    await drag(text(), by(150), { pointerType });
    expect(dialog()!.style.transform).toBe('translateX(140px)');
    await fire(text(), 'pointerup', [250, 300], { pointerType });
    expect(dialog()).toBeNull();
    expect(location.hash).toBe('#/all');
    await back();
    expect(history.state).toBe('before');
  });

  it.each([
    ['Caution', 2],
    ['Suspect', 3],
  ])('closes the one of a %s repository too, as Back does', async (_, id) => {
    await open();
    if (id === 3) await settle(() => button('Show only Suspect').click());
    await openPage(id);
    await swipe(dialog()!.querySelector('strong')!, by(150));
    expect(dialog()).toBeNull();
    await openPage(id);
    await back();
    expect(dialog()).toBeNull();
    expect(location.hash).toBe('#/all');
  });

  it.each<[string, Point[], PointerEventInit?]>([
    ['a mouse drag', by(200), { pointerType: 'mouse' }],
    ['a movement short of the threshold', by(125)],
    [
      'a swipe to the left',
      [
        [300, 300],
        [200, 300],
        [100, 300],
      ],
    ],
    ['a mostly vertical movement', by(130, 120)],
    ['a swipe that comes back', [START, [300, 300], [105, 300]]],
    [
      'a start near the edge',
      [
        [31, 300],
        [150, 300],
        [300, 300],
      ],
    ],
    ['a second finger alone', by(200), { isPrimary: false, pointerId: 2 }],
  ])('ignores %s', async (_, points, init) => {
    await open();
    await openReadme();
    await swipe(text(), points, init);
    expect(dialog()).not.toBeNull();
    expect(dialog()!.style.transform).toBe('');
  });

  it.each([
    ['the browser takes the gesture over', 'pointercancel', {}],
    ['another finger comes down', 'pointerdown', { pointerId: 2, isPrimary: false }],
  ])('comes back when %s', async (_, type, init) => {
    await open();
    await openReadme();
    await drag(text(), by(200));
    await fire(document.body, type, START, init);
    await fire(text(), 'pointerup', [300, 300]);
    expect(dialog()).not.toBeNull();
    expect(dialog()!.style.transform).toBe('');
  });

  it('does nothing while the page is zoomed', async () => {
    vi.stubGlobal('visualViewport', Object.assign(new EventTarget(), { scale: 2 }));
    await open();
    await openReadme();
    await swipe(text(), by(200));
    expect(dialog()).not.toBeNull();
  });

  it.each([30, -120])('of %i pixels does not follow a link', async (distance) => {
    await open();
    await openReadme();
    const link = dialog()!.querySelector('a[href="https://example.com/"]')!;
    const start = 200;
    const points: Point[] = [
      [start, 300],
      [start + distance, 300],
    ];
    await swipe(link, points, { pointerType: 'pen' });
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 });
    await settle(() => void link.dispatchEvent(click));
    expect(click.defaultPrevented).toBe(true);
  });

  it.each([
    ['scrolls code that has more on its left', 200, 'ltr', false],
    ['closes from code that is at its start', 0, 'ltr', true],
    ['scrolls right-to-left code that is at its start', 0, 'rtl', false],
    ['closes from right-to-left code that is at its end', -600, 'rtl', true],
  ])('%s', async (_, scrollLeft, direction, isClosed) => {
    await open();
    await openReadme();
    scrollCode(scrollLeft, direction);
    await drag(code(), by(150));
    expect(dialog()!.style.transform).toBe(isClosed ? 'translateX(140px)' : '');
    // Only a swipe keeps the browser from scrolling.
    const touchMove = new Event('touchmove', { bubbles: true, cancelable: true });
    code().dispatchEvent(touchMove);
    expect(touchMove.defaultPrevented).toBe(isClosed);
    await fire(code(), 'pointerup', [250, 300]);
    expect(dialog() === null).toBe(isClosed);
  });
});
