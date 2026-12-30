import type { ReactNode } from 'react';
import { useId } from 'react';

import { Text } from '@grasdouble/lufa_design-system';

import styles from './Section.module.css';

export function Section({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className={styles.section}>
      <Text as="h3" variant="h6" weight="semibold" id={titleId}>
        {title}
      </Text>
      {children}
    </section>
  );
}
