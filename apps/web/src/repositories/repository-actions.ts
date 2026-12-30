import type { Repository } from '@grasdouble/trends_core';
import {
  dismissRepository,
  restoreRepository,
  saveRepository,
  undoUnsave,
  unsaveRepository,
} from '@grasdouble/trends_core';

import type { ToastMessage } from '../ui/Toast.tsx';
import { currentDay } from '../format.ts';
import { shareLink } from '../share.ts';
import { userStateStore } from '../storage/storage.ts';

export type RepositoryActions = {
  /** @param savedOn day of the stars, when they are not the current ones */
  save: (repository: Repository, savedOn?: string) => void;
  /** Same, where no button tells that it is saved nor takes it back. */
  saveWithUndo: (repository: Repository, savedOn?: string) => void;
  unsave: (repository: Repository) => void;
  dismiss: (repository: Repository) => void;
  restore: (repository: Repository) => void;
  openReadme: (repository: Repository) => void;
  share: (repository: Repository) => void;
};

export function createRepositoryActions(
  showToast: (message: ToastMessage) => void,
  openReadme: (repository: Repository) => void
): RepositoryActions {
  const save = (repository: Repository, savedOn = currentDay()) =>
    userStateStore.update((state) => saveRepository(state, repository, savedOn));
  const unsave = ({ id }: Repository) => userStateStore.update((state) => unsaveRepository(state, id));
  const dismiss = (repository: Repository) => userStateStore.update((state) => dismissRepository(state, repository));
  const restore = ({ id }: Repository) => userStateStore.update((state) => restoreRepository(state, id));
  /** Reads what is stored again: Undo must not take back what another tab has just done. */
  const isIn = (list: 'saved' | 'dismissed', repository: Repository) => {
    userStateStore.sync();
    return userStateStore.getSnapshot().userState[list].some(({ id }) => id === repository.id);
  };
  return {
    save,
    saveWithUndo(repository, savedOn) {
      if (isIn('saved', repository)) return;
      save(repository, savedOn);
      showToast({ text: `Saved ${repository.fullName}`, onUndo: () => unsave(repository) });
    },
    unsave(repository) {
      // Undo brings back what was stored, with its stars, its date and its place, rather than what is on display.
      const { saved } = userStateStore.getSnapshot().userState;
      const index = saved.findIndex(({ id }) => id === repository.id);
      const entry = saved[index];
      unsave(repository);
      showToast({
        text: `Removed ${repository.fullName} from Saved`,
        onUndo: entry && (() => userStateStore.update((state) => undoUnsave(state, entry, index))),
      });
    },
    dismiss(repository) {
      if (isIn('dismissed', repository)) return;
      dismiss(repository);
      showToast({ text: `Dismissed ${repository.fullName}`, onUndo: () => restore(repository) });
    },
    restore(repository) {
      restore(repository);
      showToast({ text: `Restored ${repository.fullName}`, onUndo: () => dismiss(repository) });
    },
    openReadme,
    share: ({ fullName, url }) =>
      void shareLink(
        { title: fullName, url, subject: fullName, fallbackHint: 'Open it on GitHub to copy its address.' },
        showToast
      ),
  };
}
