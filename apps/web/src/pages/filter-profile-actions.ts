import type { Criterion, Repository } from '@grasdouble/trends_core';
import { addCriterion, findCriterion, removeCriterion } from '@grasdouble/trends_core';

import type { ToastMessage } from '../ui/Toast.tsx';
import { filterToCriterion } from '../profile/profile-options.ts';
import { updateProfile, userStateStore } from '../storage/storage.ts';

/** What an active filter can change in the **Profile**. */
export type FilterProfileActions = {
  addTaste: (filter: Criterion) => void;
  removeTaste: (filter: Criterion) => void;
  /** Also removes the filter, which would leave nothing to show. */
  exclude: (filter: Criterion) => void;
  stopExcluding: (filter: Criterion) => void;
};

export type ProfileFilterHandler = (action: keyof FilterProfileActions, filter: Criterion) => void;

type FilterProfileOptions = {
  /** Where the languages are spelled as they should be; undefined until the data is loaded. */
  repositories: readonly Repository[] | undefined;
  /** Called before a change of the tastes, which a plain `#/` depends on. */
  pinView: () => void;
  removeFilter: (filter: Criterion) => void;
  /** Can be called long after, from another page. */
  restoreFilter: (filter: Criterion) => void;
  showToast: (message: ToastMessage) => void;
};

export function createFilterProfileActions({
  repositories,
  pinView,
  removeFilter,
  restoreFilter,
  showToast,
}: FilterProfileOptions): FilterProfileActions {
  return {
    addTaste(filter) {
      const criterion = filterToCriterion(filter, repositories);
      pinView();
      updateProfile((profile) => addCriterion(profile, 'tastes', criterion));
      showToast({ text: `Added ${criterion.value} to your tastes` });
    },
    removeTaste(filter) {
      pinView();
      updateProfile((profile) => removeCriterion(profile, 'tastes', filter));
      showToast({ text: `Removed ${filter.value} from your tastes` });
    },
    exclude(filter) {
      const criterion = filterToCriterion(filter, repositories);
      const taste = findCriterion(userStateStore.getSnapshot().userState.profile.tastes, filter);
      removeFilter(filter);
      updateProfile((profile) => addCriterion(removeCriterion(profile, 'tastes', filter), 'exclusions', criterion));
      showToast({
        text: `Excluded ${criterion.value}`,
        takesFocus: true,
        // Only reverts this change, on top of whatever has changed since.
        onUndo() {
          restoreFilter(filter);
          updateProfile((profile) => {
            const restored = removeCriterion(profile, 'exclusions', filter);
            return taste === undefined ? restored : addCriterion(restored, 'tastes', { ...filter, value: taste });
          });
        },
      });
    },
    stopExcluding(filter) {
      updateProfile((profile) => removeCriterion(profile, 'exclusions', filter));
      showToast({ text: `${filter.value} is no longer excluded` });
    },
  };
}
