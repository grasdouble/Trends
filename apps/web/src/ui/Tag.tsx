import { Badge, Icon } from '@grasdouble/lufa_design-system';

import styles from './Tag.module.css';

export type TagProps = {
  label: string;
  onRemove: () => void;
};

/** Removable tag. To be replaced by https://github.com/grasdouble/Lufa-Design-System/issues/133 */
export function Tag({ label, onRemove }: TagProps) {
  return (
    <Badge variant="info" className={styles.tag}>
      <span className={styles.content}>
        <span className={styles.label}>{label}</span>
        <button type="button" className={styles.remove} aria-label={`Remove ${label}`} onClick={onRemove}>
          <Icon name="x" size="xs" />
        </button>
      </span>
    </Badge>
  );
}
