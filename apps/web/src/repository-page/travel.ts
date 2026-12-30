import { act } from 'react';

/** Of Node.js, whose types the app does without. */
declare const setImmediate: (callback: () => void) => void;

/** jsdom moves through the history in a task queued by another one, both with `setImmediate`. */
const HISTORY_TASKS = 2;

/**
 * For tests: runs an action, then lets the history move if the action asked for it. Queued behind the tasks of jsdom
 * rather than waiting for some time, which a slow render can use up before the history has moved.
 */
export const travel = (action: () => void) =>
  act(async () => {
    action();
    for (let task = 0; task < HISTORY_TASKS; task++) await new Promise<void>((resolve) => setImmediate(resolve));
  });
