import { Badge, Icon } from '@grasdouble/lufa_design-system';

import type { MenuItem } from './MenuButton.tsx';
import { MenuButton } from './MenuButton.tsx';
import styles from './Tag.module.css';

export type TagProps = {
  label: string;
  onRemove: () => void;
  /** Opened by the label. */
  menu?: { label: string; items: readonly MenuItem[] };
};

/** Removable tag. To be replaced by https://github.com/grasdouble/Lufa-Design-System/issues/133 */
export function Tag({ label, onRemove, menu }: TagProps) {
  const text = <span className={styles.label}>{label}</span>;
  return (
    <Badge variant="info" className={styles.tag}>
      <span className={styles.content}>
        {menu ? (
          <MenuButton {...menu} className={styles.name}>
            {text}
            <Icon name="chevron-down" size="xs" />
          </MenuButton>
        ) : (
          text
        )}
        <button type="button" className={styles.remove} aria-label={`Remove ${label}`} onClick={onRemove}>
          <Icon name="x" size="xs" />
        </button>
      </span>
    </Badge>
  );
}
