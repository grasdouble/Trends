import { Badge } from '@grasdouble/lufa_design-system';

import styles from './FilterBadge.module.css';

export type FilterBadgeProps = {
  kind: 'language' | 'topic';
  value: string;
  isPressed: boolean;
  onToggle: () => void;
};

/** Badge that filters the list. To be replaced by https://github.com/grasdouble/Lufa-Design-System/issues/133 */
export function FilterBadge({ kind, value, isPressed, onToggle }: FilterBadgeProps) {
  return (
    <button
      type="button"
      className={styles.button}
      aria-label={`Filter by ${kind}: ${value}`}
      aria-pressed={isPressed}
      onClick={onToggle}
    >
      <Badge variant={kind === 'language' ? 'info' : 'default'} size="sm" className={styles.badge}>
        {value}
      </Badge>
    </button>
  );
}
