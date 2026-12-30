import { useSyncExternalStore } from 'react';

import type { Profile } from '@grasdouble/trends_core';

import { createUserStateStore } from './user-state-store.ts';

/*
 * The only module that knows where state lives. The color mode is the exception: the design system
 * persists it itself.
 */

const USER_STATE_KEY = 'trends:user-state';
const INSTALL_HINT_DISMISSED_KEY = 'trends:install-hint-dismissed';
const LIST_LAYOUT_KEY = 'trends:list-layout';

const getStorage = () => window.localStorage;

export const userStateStore = createUserStateStore(getStorage, USER_STATE_KEY);

// Fired by the other tabs only; the key is null when the whole storage was cleared.
window.addEventListener('storage', ({ key }) => {
  if (key === USER_STATE_KEY || key === null) userStateStore.sync();
});

export function useUserState() {
  return useSyncExternalStore(userStateStore.subscribe, userStateStore.getSnapshot);
}

export function updateProfile(change: (profile: Profile) => Profile) {
  userStateStore.update((state) => ({ ...state, profile: change(state.profile) }));
}

/** How the lists of repositories look. Belongs to the device, not to the user state. */
export type ListLayout = 'cards' | 'rows';

export function readListLayout(): ListLayout {
  try {
    return getStorage().getItem(LIST_LAYOUT_KEY) === 'rows' ? 'rows' : 'cards';
  } catch {
    return 'cards';
  }
}

export function writeListLayout(layout: ListLayout) {
  try {
    getStorage().setItem(LIST_LAYOUT_KEY, layout);
  } catch {
    // The cards come back at the next launch.
  }
}

/** Belongs to the device, not to the user state. */
export function isInstallHintDismissed(): boolean {
  try {
    return getStorage().getItem(INSTALL_HINT_DISMISSED_KEY) !== null;
  } catch {
    return false;
  }
}

export function dismissInstallHint() {
  try {
    getStorage().setItem(INSTALL_HINT_DISMISSED_KEY, 'true');
  } catch {
    // The hint comes back at the next launch.
  }
}
