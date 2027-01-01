import type { ReactNode } from 'react';
import { useEffect, useId } from 'react';

import styles from './PopoverButton.module.css';
import popoverStyles from './usePopover.module.css';
import { usePopover } from './usePopover.ts';

/** Room left between the popover and the sides of the window, then the button, in pixels. */
const MARGIN = 16;
const GAP = 4;
const MAX_WIDTH = 320;

export type PopoverButtonProps = {
  /** Accessible name of the button. */
  label: string;
  className?: string;
  /** Content of the button. */
  icon: ReactNode;
  /** Content of the popover. A link in it that opens a page over the current one closes it. */
  children: ReactNode;
};

/** A button that shows a few lines over the page. */
export function PopoverButton({ label, className = '', icon, children }: PopoverButtonProps) {
  const { buttonRef, popoverRef, close, onBeforeToggle, onToggle } = usePopover(place);
  const id = useId();

  useEffect(() => {
    const popover = popoverRef.current;
    if (!popover) return;
    // Not a swipe of the card around it.
    const stop = (event: Event) => event.stopPropagation();
    popover.addEventListener('pointerdown', stop);
    return () => popover.removeEventListener('pointerdown', stop);
  }, [popoverRef]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        popoverTarget={id}
        title={label}
        aria-label={label}
        className={`${styles.button} ${className}`}
      >
        {icon}
      </button>
      <div
        ref={popoverRef}
        id={id}
        popover="auto"
        role="group"
        aria-label={label}
        className={`${popoverStyles.popover} ${styles.content}`}
        onBeforeToggle={onBeforeToggle}
        onToggle={onToggle}
        onClick={(event) => {
          if (!event.defaultPrevented) return;
          // The page about to open gives the focus back to what has it now.
          close();
          buttonRef.current?.focus({ preventScroll: true });
        }}
      >
        {children}
      </div>
    </>
  );
}

/** Under the button or above it, wherever there is more room, and within the window. */
function place(popover: HTMLElement, button: HTMLElement) {
  const { top, bottom, right } = button.getBoundingClientRect();
  const { clientWidth, clientHeight } = document.documentElement;
  const width = Math.min(MAX_WIDTH, clientWidth - 2 * MARGIN);
  const isBelow = clientHeight - bottom >= top;
  popover.style.width = `${width}px`;
  popover.style.left = `${Math.max(MARGIN, Math.min(right, clientWidth - MARGIN) - width)}px`;
  popover.style.top = isBelow ? `${bottom + GAP}px` : 'auto';
  popover.style.bottom = isBelow ? 'auto' : `${clientHeight - top + GAP}px`;
  popover.style.maxHeight = `${(isBelow ? clientHeight - bottom : top) - GAP - MARGIN}px`;
}
