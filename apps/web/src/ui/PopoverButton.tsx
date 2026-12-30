import type { ReactNode } from 'react';
import { useEffect, useId, useRef, useState } from 'react';

import styles from './PopoverButton.module.css';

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

/**
 * A button that shows a few lines over the page. The browser puts them above everything, whatever hides its overflow
 * around, and closes them on Escape, on a tap outside and when a dialog opens.
 */
export function PopoverButton({ label, className = '', icon, children }: PopoverButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    const popover = popoverRef.current;
    if (!popover) return;
    // Not a swipe of the card around it.
    const stop = (event: Event) => event.stopPropagation();
    popover.addEventListener('pointerdown', stop);
    return () => popover.removeEventListener('pointerdown', stop);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    // It would stay where it is while its button moves, or while the page changes.
    const close = () => popoverRef.current?.hidePopover();
    const types = ['scroll', 'resize', 'popstate'];
    for (const type of types) window.addEventListener(type, close);
    return () => {
      for (const type of types) window.removeEventListener(type, close);
    };
  }, [isOpen]);

  /** The tap that closes it does nothing else: it could open what is under the finger. */
  useEffect(() => {
    if (!isOpen) return;
    const swallowClick = ({ target }: PointerEvent) => {
      if (popoverRef.current?.contains(target as Node) || buttonRef.current?.contains(target as Node)) return;
      const tap = new AbortController();
      const options = { capture: true, signal: tap.signal };
      window.addEventListener('pointerdown', () => tap.abort(), options);
      window.addEventListener(
        'click',
        (event) => {
          tap.abort();
          // The keyboard clicks without any pointer.
          if (event.detail === 0) return;
          event.preventDefault();
          event.stopPropagation();
        },
        options
      );
    };
    document.addEventListener('pointerdown', swallowClick, true);
    return () => document.removeEventListener('pointerdown', swallowClick, true);
  }, [isOpen]);

  /** Under the button or above it, wherever there is more room, and within the window. */
  const place = (popover: HTMLElement) => {
    if (!buttonRef.current) return;
    const { top, bottom, right } = buttonRef.current.getBoundingClientRect();
    const { clientWidth, clientHeight } = document.documentElement;
    const width = Math.min(MAX_WIDTH, clientWidth - 2 * MARGIN);
    const isBelow = clientHeight - bottom >= top;
    popover.style.width = `${width}px`;
    popover.style.left = `${Math.max(MARGIN, Math.min(right, clientWidth - MARGIN) - width)}px`;
    popover.style.top = isBelow ? `${bottom + GAP}px` : 'auto';
    popover.style.bottom = isBelow ? 'auto' : `${clientHeight - top + GAP}px`;
    popover.style.maxHeight = `${(isBelow ? clientHeight - bottom : top) - GAP - MARGIN}px`;
  };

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
        className={styles.popover}
        onBeforeToggle={(event) => {
          if (event.newState === 'open') place(event.currentTarget);
        }}
        onToggle={(event) => setIsOpen(event.newState === 'open')}
        onClick={(event) => {
          if (!event.defaultPrevented) return;
          // The page about to open gives the focus back to what has it now.
          event.currentTarget.hidePopover();
          buttonRef.current?.focus({ preventScroll: true });
        }}
      >
        {children}
      </div>
    </>
  );
}
