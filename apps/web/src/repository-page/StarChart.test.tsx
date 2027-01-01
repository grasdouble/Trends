import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { StarChart } from './StarChart.tsx';

/** From Dec 23 to Dec 26. */
const DAILY_STARS = [1_200, 0, 1, 30];
const LEFT = 50;
const WIDTH = 400;

let unmount: () => void;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(LEFT, 0, WIDTH, 160));
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  unmount = () => {
    act(() => root.unmount());
    container.remove();
  };
  act(() => root.render(<StarChart dailyStars={DAILY_STARS} collectedAt="2026-12-27T10:00:00.000Z" />));
});

afterEach(() => {
  unmount();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const slider = () => document.querySelector<HTMLElement>('[role="slider"]')!;
const caption = () => document.querySelector('figcaption')!.textContent;
const TITLE = 'New stars per day: 1,231 in 4 days';

const point = (type: string, x: number, init: PointerEventInit = {}) =>
  act(
    () =>
      void slider().dispatchEvent(
        new PointerEvent(type, { bubbles: true, isPrimary: true, pointerType: 'mouse', clientX: LEFT + x, ...init })
      )
  );
const touch = (type: string, x: number, init: PointerEventInit = {}) =>
  point(type, x, { pointerType: 'touch', buttons: type === 'pointerup' ? 0 : 1, ...init });
/** @returns whether the page is kept from using the key */
const press = (key: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  act(() => void slider().dispatchEvent(event));
  return event.defaultPrevented;
};

it('tells the day under the mouse until it leaves, even one without stars', () => {
  expect(caption()).toBe(TITLE);
  point('pointermove', 5);
  expect(caption()).toBe(`${TITLE}Dec 23, 2026: 1,200 new stars`);
  point('pointermove', 150);
  expect(caption()).toBe(`${TITLE}Dec 24, 2026: 0 new stars`);
  point('pointermove', 399);
  expect(caption()).toBe(`${TITLE}Dec 26, 2026: 30 new stars`);
  // React makes it out of `pointerout`.
  point('pointerout', 401);
  expect(caption()).toBe(TITLE);
});

it('follows a finger, past the sides too, and keeps the day where it was lifted', () => {
  touch('pointerdown', 150);
  expect(caption()).toContain('Dec 24, 2026');
  touch('pointermove', 250);
  expect(caption()).toContain('Dec 25, 2026: 1 new star');
  touch('pointermove', -30);
  expect(caption()).toContain('Dec 23, 2026');
  touch('pointermove', 450);
  touch('pointerup', 450);
  touch('pointerout', 450);
  expect(caption()).toContain('Dec 26, 2026');
  act(() => slider().blur());
  expect(caption()).toBe(TITLE);
});

it('ignores a second finger, and forgets the day when the browser scrolls instead', () => {
  touch('pointerdown', 150);
  touch('pointermove', 350, { isPrimary: false, pointerId: 2 });
  expect(caption()).toContain('Dec 24, 2026');
  touch('pointercancel', 150);
  expect(caption()).toBe(TITLE);
});

it('goes through the days with the keyboard, from the last one', () => {
  act(() => slider().focus());
  expect(caption()).toContain('Dec 26, 2026: 30 new stars');
  expect(slider().getAttribute('aria-valuetext')).toBe('Dec 26, 2026: 30 new stars');
  for (const [key, expected] of [
    ['ArrowRight', 'Dec 26, 2026: 30 new stars'],
    ['ArrowLeft', 'Dec 25, 2026: 1 new star'],
    ['Home', 'Dec 23, 2026: 1,200 new stars'],
    ['ArrowLeft', 'Dec 23, 2026: 1,200 new stars'],
    ['ArrowRight', 'Dec 24, 2026: 0 new stars'],
    ['End', 'Dec 26, 2026: 30 new stars'],
  ] as const) {
    expect(press(key)).toBe(true);
    expect(slider().getAttribute('aria-valuetext')).toBe(expected);
  }
  act(() => slider().blur());
  expect(caption()).toBe(TITLE);
});

it('leaves the other keys to the page and the browser', () => {
  act(() => slider().focus());
  expect(press('Escape')).toBe(false);
  expect(press('ArrowLeft', { altKey: true })).toBe(false);
  expect(caption()).toContain('Dec 26, 2026');
});
