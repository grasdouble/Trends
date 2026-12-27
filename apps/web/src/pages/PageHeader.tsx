import { Text } from '@grasdouble/lufa_design-system';

import styles from './PageHeader.module.css';

export function PageHeader({ title, description }: { title: string; description: string }) {
  return (
    <header className={styles.header}>
      <Text as="h1" variant="h3" weight="semibold">
        {title}
      </Text>
      <Text color="secondary">{description}</Text>
    </header>
  );
}
