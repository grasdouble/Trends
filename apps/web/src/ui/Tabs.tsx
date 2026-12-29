import type { KeyboardEvent, ReactNode } from 'react';
import { useId, useRef } from 'react';

import styles from './Tabs.module.css';

export type TabsProps<T extends string> = {
  /** Accessible name of the tab list. */
  label: string;
  tabs: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  /** Control at the end of the row of tabs. */
  trailing?: ReactNode;
  /** Content of the selected tab. */
  children: ReactNode;
};

/** The arrow keys select a tab. To be replaced by https://github.com/grasdouble/Lufa-Design-System/issues/127 */
export function Tabs<T extends string>({ label, tabs, value, onChange, trailing, children }: TabsProps<T>) {
  const id = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const selectedIndex = tabs.findIndex((tab) => tab.value === value);

  const handleKeyDown = (event: KeyboardEvent) => {
    const targets: Partial<Record<string, number>> = {
      ArrowLeft: (selectedIndex - 1 + tabs.length) % tabs.length,
      ArrowRight: (selectedIndex + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    const index = targets[event.key];
    const tab = index === undefined ? undefined : tabs[index];
    if (index === undefined || !tab) return;
    event.preventDefault();
    onChange(tab.value);
    (listRef.current?.children[index] as HTMLElement).focus();
  };

  return (
    <>
      <div className={styles.bar}>
        <div ref={listRef} role="tablist" aria-label={label} className={styles.list} onKeyDown={handleKeyDown}>
          {tabs.map((tab) => (
            <button
              key={tab.value}
              type="button"
              role="tab"
              id={`${id}-${tab.value}`}
              aria-selected={tab.value === value}
              aria-controls={`${id}-panel`}
              tabIndex={tab.value === value ? 0 : -1}
              className={styles.tab}
              onClick={() => onChange(tab.value)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {trailing}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${value}`}>
        {children}
      </div>
    </>
  );
}
