import type { MouseEvent } from 'react';

import type { Filters } from '@grasdouble/trends_core';
import { Button, Cluster } from '@grasdouble/lufa_design-system';
import { NO_FILTERS, toggleTopic } from '@grasdouble/trends_core';

import { Tag } from '../ui/Tag.tsx';
import styles from './ActiveFilters.module.css';

export type ActiveFiltersProps = {
  filters: Filters;
  onChange: (filters: Filters) => void;
};

export function ActiveFilters({ filters, onChange }: ActiveFiltersProps) {
  const { language, topics } = filters;
  return (
    // Every button in here takes itself away, and the focus with it.
    <div className={styles.filters} onClickCapture={focusNeighbor}>
      <Cluster as="ul" spacing="compact" className={styles.list} aria-label="Filters">
        {language !== null && (
          <li>
            <Tag label={language} onRemove={() => onChange({ ...filters, language: null })} />
          </li>
        )}
        {topics.map((topic) => (
          <li key={topic}>
            <Tag label={topic} onRemove={() => onChange(toggleTopic(filters, topic))} />
          </li>
        ))}
      </Cluster>
      {topics.length + (language === null ? 0 : 1) > 1 && (
        <Button appearance="ghost" variant="neutral" size="sm" onClick={() => onChange(NO_FILTERS)}>
          Clear filters
        </Button>
      )}
    </div>
  );
}

function focusNeighbor({ target }: MouseEvent) {
  const button = (target as Element).closest('button');
  if (!button) return;
  const item = button.closest('li');
  const neighbor = (item?.nextElementSibling ?? item?.previousElementSibling)?.querySelector('button');
  (neighbor ?? document.querySelector('main'))?.focus({ preventScroll: true });
}
