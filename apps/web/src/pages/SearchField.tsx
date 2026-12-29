import type { Ref } from 'react';

import { Button, Input } from '@grasdouble/lufa_design-system';

import styles from './SearchField.module.css';

export type SearchFieldProps = {
  ref: Ref<HTMLInputElement>;
  value: string;
  onChange: (value: string) => void;
  onClose: () => void;
};

export function SearchField({ ref, value, onChange, onClose }: SearchFieldProps) {
  return (
    <div role="search" className={styles.search}>
      <Input
        ref={ref}
        type="search"
        size="sm"
        className={styles.input}
        aria-label="Search in this view"
        placeholder="Name, description or topic"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          onClose();
        }}
      />
      <Button
        appearance="ghost"
        variant="neutral"
        size="sm"
        iconLeft="x"
        aria-label="Clear and close the search"
        className={styles.close}
        onClick={onClose}
      />
    </div>
  );
}
