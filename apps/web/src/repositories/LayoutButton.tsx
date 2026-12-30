import { Button } from '@grasdouble/lufa_design-system';

import type { ListLayout } from '../storage/storage.ts';
import { LayoutIcon } from '../ui/LayoutIcon.tsx';
import styles from './LayoutButton.module.css';

export type LayoutButtonProps = {
  layout: ListLayout;
  onChange: (layout: ListLayout) => void;
};

/** Switches to the other layout, which it names and draws. */
export function LayoutButton({ layout, onChange }: LayoutButtonProps) {
  const isCards = layout === 'cards';
  const label = isCards ? 'Show as compact list' : 'Show as cards';
  return (
    <Button
      appearance="ghost"
      variant="neutral"
      size="sm"
      className={styles.button}
      title={label}
      aria-label={label}
      onClick={() => onChange(isCards ? 'rows' : 'cards')}
    >
      <LayoutIcon name={isCards ? 'list' : 'grid'} />
    </Button>
  );
}
