import type { ReactNode } from 'react';
import { useId, useLayoutEffect, useRef } from 'react';

import { Button, Text } from '@grasdouble/lufa_design-system';

import styles from './Dialog.module.css';

export type DialogProps = {
  title: string;
  /** `side`: full screen on mobile, a drawer on wider screens. */
  placement: 'center' | 'side';
  onClose: () => void;
  footer: ReactNode;
  children: ReactNode;
};

/** Modal for as long as it is rendered. To be replaced by https://github.com/grasdouble/Lufa-Design-System/issues/130 */
export function Dialog({ title, placement, onClose, footer, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  // A layout effect closes the dialog before it leaves the document, which gives the focus back.
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className={`${styles.dialog} ${styles[placement]}`}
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
      <div className={styles.content}>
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
        <footer className={styles.footer}>{footer}</footer>
      </div>
    </dialog>
  );
}
