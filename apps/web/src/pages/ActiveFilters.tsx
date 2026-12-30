import type { MouseEvent } from 'react';

import type { Criterion, Filters, Profile } from '@grasdouble/trends_core';
import { Button, Cluster } from '@grasdouble/lufa_design-system';
import { findCriterion, NO_FILTERS, removeFilter } from '@grasdouble/trends_core';

import type { MenuItem } from '../ui/MenuButton.tsx';
import type { ProfileFilterHandler } from './filter-profile-actions.ts';
import { Tag } from '../ui/Tag.tsx';
import styles from './ActiveFilters.module.css';

export type ActiveFiltersProps = {
  filters: Filters;
  onChange: (filters: Filters) => void;
  profile: Profile;
  onProfileChange: ProfileFilterHandler;
};

export function ActiveFilters({ filters, onChange, profile, onProfileChange }: ActiveFiltersProps) {
  const { language, topics } = filters;
  const active: Criterion[] = topics.map((value) => ({ kind: 'topics', value }));
  if (language !== null) active.unshift({ kind: 'languages', value: language });

  const menuItems = (filter: Criterion): MenuItem[] => {
    if (findCriterion(profile.exclusions, filter) !== undefined) {
      return [{ label: 'Stop excluding', onSelect: () => onProfileChange('stopExcluding', filter) }];
    }
    return [
      findCriterion(profile.tastes, filter) === undefined
        ? { label: 'Add to my tastes', onSelect: () => onProfileChange('addTaste', filter) }
        : { label: 'Remove from my tastes', onSelect: () => onProfileChange('removeTaste', filter) },
      { label: 'Exclude', onSelect: () => onProfileChange('exclude', filter) },
    ];
  };

  return (
    <div className={styles.filters} onClickCapture={focusNeighbor}>
      <Cluster as="ul" spacing="compact" className={styles.list} aria-label="Filters">
        {active.map((filter) => (
          <li key={`${filter.kind} ${filter.value}`}>
            <Tag
              label={filter.value}
              onRemove={() => onChange(removeFilter(filters, filter))}
              menu={{ label: `${filter.value}: tastes and exclusions`, items: menuItems(filter) }}
            />
          </li>
        ))}
      </Cluster>
      {active.length > 1 && (
        <Button appearance="ghost" variant="neutral" size="sm" onClick={() => onChange(NO_FILTERS)}>
          Clear filters
        </Button>
      )}
    </div>
  );
}

/** The buttons that take themselves away, and the focus with them: all but those of the menus. */
const REMOVAL_BUTTON = 'button:not([aria-haspopup], [role="menuitem"])';

function focusNeighbor({ target }: MouseEvent) {
  const button = (target as Element).closest('button');
  if (!button?.matches(REMOVAL_BUTTON)) return;
  const item = button.closest('li');
  const neighbor = (item?.nextElementSibling ?? item?.previousElementSibling)?.querySelector<HTMLElement>(
    REMOVAL_BUTTON
  );
  (neighbor ?? document.querySelector('main'))?.focus({ preventScroll: true });
}
