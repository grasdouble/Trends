import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { formatDay } from '../format.ts';
import {
  availableDays,
  calendar,
  dayButton,
  dayCell,
  openCalendar,
  pickDay,
  stubPopovers,
} from '../ui/calendar-fixtures.ts';
import { DayPicker } from './DayPicker.tsx';

const LATEST = '2027-01-01';
/** Nothing in November, and gaps in December. */
const PAST_DAYS = ['2026-12-31', '2026-12-30', '2026-12-07', '2026-10-31', '2026-10-05'];

const onChange = vi.fn<(day: string | null) => void>();
let unmount: () => void;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  stubPopovers();
});

afterEach(() => {
  unmount();
  onChange.mockReset();
  vi.unstubAllGlobals();
});

async function open(initialDay: string | null, pastDays = PAST_DAYS) {
  function Page() {
    const [day, setDay] = useState(initialDay);
    onChange.mockImplementation(setDay);
    return <DayPicker latestDay={LATEST} pastDays={pastDays} value={day} onChange={onChange} />;
  }
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  unmount = () => {
    act(() => root.unmount());
    container.remove();
  };
  act(() => root.render(<Page />));
  await openCalendar();
}

const month = () => document.getElementById(calendar()!.getAttribute('aria-labelledby')!)?.textContent;
const monthButton = (name: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${name} month"]`)!;
const click = (element: HTMLElement) => act(() => element.click());
const press = (key: string, options: KeyboardEventInit = {}) =>
  act(() => {
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options })
    );
  });
const focused = () => document.activeElement?.getAttribute('aria-label');
const full = (day: string) => formatDay(day, 'full');

it('opens on the month of the selected day, where only the published days are available', async () => {
  await open('2026-12-30');
  expect(month()).toBe('December 2026');
  expect(availableDays()).toEqual([7, 30, 31]);
  expect(calendar()!.querySelectorAll('button')).toHaveLength(31);
  expect(calendar()!.querySelector('[aria-selected="true"]')?.contains(dayCell('2026-12-30')!)).toBe(true);
  expect(focused()).toBe('Wednesday, December 30, 2026');
});

it('starts the weeks on Monday', async () => {
  await open('2026-12-30');
  const rows = [...calendar()!.querySelectorAll('tr')].map((row) => [...row.cells].map((cell) => cell.textContent));
  expect(rows[0]).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
  expect(rows[1]).toEqual(['', '1', '2', '3', '4', '5', '6']);
  expect(rows.at(-1)).toEqual(['28', '29', '30', '31', '', '', '']);
});

it('picks an available day, closes and gives the focus back', async () => {
  await open('2026-12-30');
  click(dayCell('2026-12-07')!);
  expect(onChange.mock.calls).toEqual([['2026-12-07']]);
  expect(calendar()).toBeNull();
  expect(document.activeElement).toBe(dayButton());
  expect(dayButton()?.textContent).toBe('Dec 7, 2026');
});

it('ignores a day that is not available', async () => {
  await open('2026-12-30');
  click(dayCell('2026-12-08')!);
  expect(onChange).not.toHaveBeenCalled();
  expect(calendar()).not.toBeNull();
});

it('takes the most recent day for the latest', async () => {
  await open('2026-12-31');
  click(monthButton('Next'));
  click(dayCell(LATEST)!);
  expect(onChange.mock.calls).toEqual([[null]]);
  expect(dayButton()?.textContent).toBe('Latest (Jan 1)');

  // Already there: nothing to change.
  await pickDay(LATEST);
  expect(onChange).toHaveBeenCalledOnce();
  expect(calendar()).toBeNull();
});

it('only goes through the months with available days', async () => {
  await open(null);
  expect(month()).toBe('January 2027');
  expect(monthButton('Next').getAttribute('aria-disabled')).toBe('true');
  click(monthButton('Next'));
  expect(month()).toBe('January 2027');

  click(monthButton('Previous'));
  expect(month()).toBe('December 2026');
  click(monthButton('Previous'));
  expect(month()).toBe('October 2026');
  expect(monthButton('Previous').getAttribute('aria-disabled')).toBe('true');
  click(monthButton('Previous'));
  expect(month()).toBe('October 2026');
});

it.each([
  ['ArrowLeft', '2026-12-30', '2026-12-29'],
  ['ArrowRight', '2026-12-31', LATEST],
  ['ArrowUp', '2026-12-30', '2026-12-23'],
  ['ArrowDown', '2026-12-07', '2026-12-14'],
  ['Home', '2026-12-31', '2026-12-28'],
  // Not into the next month.
  ['End', '2026-12-30', '2026-12-31'],
  // Over November, which has none.
  ['PageUp', '2026-12-31', '2026-10-31'],
  ['PageDown', '2026-10-31', '2026-12-31'],
  ['ArrowUp', '2026-12-07', '2026-11-30', '2026-10-31'],
  ['ArrowRight', '2026-10-31', '2026-11-01', '2026-12-07'],
  // Neither before the first available day nor after the last one.
  ['ArrowUp', '2026-10-05', '2026-09-28', '2026-10-05'],
  ['ArrowDown', '2026-12-31', '2027-01-07', LATEST],
])('moves with %s from %s', async (key, from, target, reached = target) => {
  await open(from);
  press(key);
  expect(focused()).toBe(full(reached));
  expect(calendar()!.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
});

it('keeps Tab within the calendar', async () => {
  await open('2026-12-30');
  press('Tab');
  expect(document.activeElement).toBe(monthButton('Previous'));
  press('Tab', { shiftKey: true });
  expect(focused()).toBe(full('2026-12-30'));
});

it.each(['popstate', 'scroll', 'resize'])('closes on %s, as other popovers do', async (type) => {
  await open('2026-12-30');
  act(() => void window.dispatchEvent(new Event(type)));
  expect(calendar()).toBeNull();
  expect(onChange).not.toHaveBeenCalled();
});

it('starts over from the selected day when it opens again', async () => {
  await open('2026-12-30');
  click(monthButton('Previous'));
  act(() => void window.dispatchEvent(new Event('popstate')));
  await openCalendar();
  expect(month()).toBe('December 2026');
  expect(focused()).toBe(full('2026-12-30'));
});
