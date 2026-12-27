import type { ReactNode } from 'react';

import { Text } from '@grasdouble/lufa_design-system';

import styles from './EmptyState.module.css';

export type EmptyStateProps = {
  title: string;
  description: ReactNode;
  action?: ReactNode;
};

/** To be replaced by https://github.com/grasdouble/Lufa-Design-System/issues/132 */
export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className={styles.emptyState}>
      <Text as="h2" variant="h5" weight="semibold" align="center">
        {title}
      </Text>
      <Text color="secondary" align="center">
        {description}
      </Text>
      {action}
    </div>
  );
}
