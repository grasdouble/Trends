import type { Repository } from '@grasdouble/trends_core';
import { dismissRepository, restoreRepository, saveRepository, unsaveRepository } from '@grasdouble/trends_core';

import type { ToastMessage } from '../ui/Toast.tsx';
import { userStateStore } from '../storage/storage.ts';

export type RepositoryActions = {
  save: (repository: Repository) => void;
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
  const save = (repository: Repository) => userStateStore.update((state) => saveRepository(state, repository));
  const unsave = ({ id }: Repository) => userStateStore.update((state) => unsaveRepository(state, id));
  const dismiss = (repository: Repository) => userStateStore.update((state) => dismissRepository(state, repository));
  const restore = ({ id }: Repository) => userStateStore.update((state) => restoreRepository(state, id));
  return {
    save,
    unsave(repository) {
      unsave(repository);
      showToast({ text: `Removed ${repository.fullName} from Saved`, onUndo: () => save(repository) });
    },
    dismiss(repository) {
      dismiss(repository);
      showToast({ text: `Dismissed ${repository.fullName}`, onUndo: () => restore(repository) });
    },
    restore(repository) {
      restore(repository);
      showToast({ text: `Restored ${repository.fullName}`, onUndo: () => dismiss(repository) });
    },
    openReadme,
    share: (repository) => void shareRepository(repository, showToast),
  };
}

/** Opens the native share sheet; without one, or when it fails, copies the link. */
async function shareRepository({ fullName, url }: Repository, showToast: (message: ToastMessage) => void) {
  if ('share' in navigator) {
    try {
      await navigator.share({ title: fullName, url });
      return;
    } catch (error) {
      // Cancelled by the user, or a second tap while the sheet is already open.
      const { name } = error as DOMException;
      if (name === 'AbortError' || name === 'InvalidStateError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    showToast({ text: `Link to ${fullName} copied` });
  } catch {
    showToast({
      text: `The link to ${fullName} could not be shared nor copied. Open it on GitHub to copy its address.`,
    });
  }
}
