import { act } from 'react';

import { formatDay } from '../format.ts';

/** Runs an action and everything it triggers, responses included. */
const settle = (action: () => void) =>
  act(() => {
    action();
    return Promise.resolve();
  });

/** jsdom has no popovers: this only does what the browser does when the page closes one. */
export function stubPopovers() {
  HTMLElement.prototype.hidePopover = function () {
    this.style.display = '';
    dispatchToggle(this, 'toggle', 'closed');
  };
}

const dispatchToggle = (popover: HTMLElement, type: 'beforetoggle' | 'toggle', newState: 'open' | 'closed') =>
  popover.dispatchEvent(Object.assign(new Event(type), { newState }));

/** The button that shows the chosen day. */
export const dayButton = () => document.querySelector<HTMLButtonElement>('button[aria-label^="Day: "]');

export async function openCalendar() {
  const popover = document.getElementById(dayButton()!.getAttribute('popovertarget')!)!;
  await settle(() => dispatchToggle(popover, 'beforetoggle', 'open'));
  // Nothing takes the focus in an element that jsdom keeps hidden.
  popover.style.display = 'block';
  // In a task of its own in the browser.
  await settle(() => dispatchToggle(popover, 'toggle', 'open'));
}

export const calendar = () => document.querySelector<HTMLTableElement>('table[role="grid"]');

/** Button of a day in the month on display. */
export const dayCell = (day: string) =>
  calendar()?.querySelector<HTMLButtonElement>(`[aria-label="${formatDay(day, 'full')}"]`);

/** Opens the calendar and picks a day of the month it opens on. */
export async function pickDay(day: string) {
  await openCalendar();
  await settle(() => dayCell(day)!.click());
}

/** Numbers of the days that can be picked in the month on display. */
export const availableDays = () =>
  [...(calendar()?.querySelectorAll('button[aria-disabled="false"]') ?? [])].map((day) => Number(day.textContent));
