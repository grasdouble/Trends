import type { ReactNode } from 'react';

import { Text } from '@grasdouble/lufa_design-system';

import styles from './PageHeader.module.css';

export type PageHeaderProps = {
  title: string;
  description: string;
  /** Button at the end of the title. */
  action?: ReactNode;
};

export function PageHeader({ title, description, action }: PageHeaderProps) {
  return (
    <header className={styles.header}>
      <div className={styles.title}>
        <Text as="h1" variant="h3" weight="semibold">
          {title}
        </Text>
        {action}
      </div>
      <Text color="secondary">{description}</Text>
    </header>
  );
}
