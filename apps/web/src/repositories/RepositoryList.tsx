import type { ReactNode } from 'react';
import { useState } from 'react';

import type { Repository } from '@grasdouble/trends_core';
import { Button } from '@grasdouble/lufa_design-system';

import type { ListLayout } from '../storage/storage.ts';
import styles from './RepositoryList.module.css';

const PAGE_SIZE = 30;

export type RepositoryListProps<T> = {
  /** Accessible name of the list. */
  label: string;
  layout: ListLayout;
  items: readonly T[];
  getRepository: (item: T) => Repository;
  /** Renders the card of an item. */
  children: (item: T) => ReactNode;
};

export function RepositoryList<T>({ label, layout, items, getRepository, children }: RepositoryListProps<T>) {
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  return (
    <>
      <ol className={layout === 'rows' ? styles.rows : styles.cards} aria-label={label}>
        {items.slice(0, visibleCount).map((item) => (
          <li key={getRepository(item).id}>{children(item)}</li>
        ))}
      </ol>
      {items.length > visibleCount && (
        <div className={styles.more}>
          <Button appearance="outline" variant="neutral" onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}>
            Show more
          </Button>
        </div>
      )}
    </>
  );
}
