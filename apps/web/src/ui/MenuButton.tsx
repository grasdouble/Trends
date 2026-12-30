import type { KeyboardEvent, ReactNode } from 'react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import styles from './MenuButton.module.css';

/** Room left between the menu and the side of the window, in pixels. */
const MARGIN = 16;

export type MenuItem = { label: string; onSelect: () => void };

export type MenuButtonProps = {
  /** Accessible name of the button and of its menu. */
  label: string;
  items: readonly MenuItem[];
  className?: string;
  /** Content of the button. */
  children: ReactNode;
};

/** To be replaced by https://github.com/grasdouble/Lufa-Design-System/issues/150 */
export function MenuButton({ label, items, className, children }: MenuButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!isOpen || !menu) return;
    const overflow = menu.getBoundingClientRect().right - (document.documentElement.clientWidth - MARGIN);
    if (overflow > 0) menu.style.left = `${-overflow}px`;
    (menu.firstElementChild as HTMLElement | null)?.focus();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    // A tap outside does not always move the focus on a touch screen.
    const closeFromOutside = ({ target }: PointerEvent) => {
      if (!rootRef.current?.contains(target as Node)) setIsOpen(false);
    };
    document.addEventListener('pointerdown', closeFromOutside);
    return () => document.removeEventListener('pointerdown', closeFromOutside);
  }, [isOpen]);

  const close = () => {
    setIsOpen(false);
    buttonRef.current?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (!isOpen) {
      if (event.key !== 'ArrowDown') return;
      event.preventDefault();
      setIsOpen(true);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    const elements = [...(menuRef.current?.children ?? [])] as HTMLElement[];
    const index = elements.indexOf(document.activeElement as HTMLElement);
    const targets: Partial<Record<string, number>> = {
      ArrowDown: (index + 1) % elements.length,
      ArrowUp: (Math.max(index, 0) - 1 + elements.length) % elements.length,
      Home: 0,
      End: elements.length - 1,
    };
    const target = targets[event.key];
    if (target === undefined) return;
    event.preventDefault();
    elements[target]?.focus();
  };

  return (
    <span
      ref={rootRef}
      className={styles.root}
      onKeyDown={handleKeyDown}
      // Safari does not give the focus to a pressed button: without this, the press would close the menu.
      onMouseDown={(event) => event.preventDefault()}
      onBlur={({ currentTarget, relatedTarget }) => {
        if (!currentTarget.contains(relatedTarget)) setIsOpen(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className={className}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
      >
        {children}
      </button>
      {isOpen && (
        <div ref={menuRef} role="menu" aria-label={label} className={styles.menu}>
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              tabIndex={-1}
              className={styles.item}
              onClick={() => {
                close();
                item.onSelect();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </span>
  );
}
