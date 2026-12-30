import type { ReactNode } from 'react';
import { useId, useLayoutEffect, useRef, useState } from 'react';

import { Button, Text } from '@grasdouble/lufa_design-system';

import styles from './Dialog.module.css';
import { useSwipes } from './swipe.ts';

export type DialogProps = {
  title: string;
  /** `side`: full screen on mobile, a drawer on wider screens. On a touch screen, a swipe to the right closes it. */
  placement: 'center' | 'side';
  /** Must stop rendering the dialog. */
  onClose: () => void;
  footer?: ReactNode;
  /** What floats over the dialog: nothing outside of it can be used while it is open. */
  overlay?: ReactNode;
  children: ReactNode;
};

/** Modal for as long as it is rendered. To be replaced by https://github.com/grasdouble/Lufa-Design-System/issues/130 */
export function Dialog({ title, placement, onClose, footer, overlay, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [isDragging, setIsDragging] = useState(false);

  // A layout effect closes the dialog before it leaves the document, which gives the focus back.
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const moveTo = (transform: string) => {
    if (ref.current) ref.current.style.transform = transform;
  };
  const isSwipeable = useSwipes(contentRef, {
    isEnabled: placement === 'side',
    only: 'right',
    onMove: ({ offset }) => {
      moveTo(`translateX(${Math.max(offset, 0)}px)`);
      setIsDragging(true);
    },
    onEnd: (direction) => {
      // Stays where it was released until it goes away.
      if (direction === 'right') {
        onClose();
        return;
      }
      moveTo('');
      setIsDragging(false);
    },
  });

  const className = [styles.dialog, styles[placement], isSwipeable && styles.swipeable, isDragging && styles.dragging]
    .filter(Boolean)
    .join(' ');

  return (
    <dialog
      ref={ref}
      className={className}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        // The content covers the whole dialog: only the backdrop targets the dialog itself.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div ref={contentRef} className={styles.content}>
        <header className={styles.header}>
          <Text as="h2" variant="h5" weight="semibold" id={titleId} className={styles.title}>
            {title}
          </Text>
          <Button appearance="ghost" variant="neutral" iconLeft="x" aria-label="Close" onClick={onClose} />
        </header>
        {/* Focusable so that the keyboard can scroll it. */}
        <div className={styles.body} tabIndex={placement === 'side' ? 0 : undefined}>
          {children}
        </div>
        {footer && <footer className={styles.footer}>{footer}</footer>}
      </div>
      {overlay}
    </dialog>
  );
}
