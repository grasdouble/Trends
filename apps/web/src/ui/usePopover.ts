import type { RefObject, ToggleEvent } from 'react';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

export type Popover = {
  buttonRef: RefObject<HTMLButtonElement | null>;
  popoverRef: RefObject<HTMLDivElement | null>;
  isOpen: boolean;
  close: () => void;
  onBeforeToggle: (event: ToggleEvent<HTMLElement>) => void;
  onToggle: (event: ToggleEvent<HTMLElement>) => void;
};

/**
 * For a button whose `popoverTarget` is an element with `popover="auto"`. The browser puts it above everything, whatever
 * hides its overflow around, and closes it on Escape, on a tap outside and when a dialog opens.
 * @param place sets the position of the popover, just before it shows; its content is already rendered with `isOpen`
 */
export function usePopover(place: (popover: HTMLElement, button: HTMLElement) => void): Popover {
  const [isOpen, setIsOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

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
      // Nor does it take the focus.
      window.addEventListener('mousedown', (event) => event.preventDefault(), options);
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

  return {
    buttonRef,
    popoverRef,
    isOpen,
    close: () => popoverRef.current?.hidePopover(),
    onBeforeToggle: (event) => {
      if (event.newState !== 'open') return;
      flushSync(() => setIsOpen(true));
      if (buttonRef.current) place(event.currentTarget, buttonRef.current);
    },
    onToggle: (event) => setIsOpen(event.newState === 'open'),
  };
}
