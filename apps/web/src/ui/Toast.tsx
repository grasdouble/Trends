import { useEffect, useId, useRef } from 'react';

import { Button } from '@grasdouble/lufa_design-system';

import styles from './Toast.module.css';

const DURATION_MS = 7_000;
const LONG_DURATION_MS = 20_000;

export type ToastMessage = {
  text: string;
  onUndo?: () => void;
  /** For an action whose control is gone: Undo gets the focus in its place, and the message stays longer. */
  takesFocus?: boolean;
};

export type ToastProps = {
  /** A new object restarts the timer, even with the same text. */
  message: ToastMessage | null;
  onClose: () => void;
};

/** Always rendered, so that its live region announces messages. To be replaced by https://github.com/grasdouble/Lufa-Design-System/issues/131 */
export function Toast({ message, onClose }: ToastProps) {
  const ref = useRef<HTMLDivElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const textId = useId();
  const onUndo = message?.onUndo;

  useEffect(() => {
    if (!message) return;
    if (message.takesFocus) undoRef.current?.focus({ preventScroll: true });
    const timer = setInterval(
      () => {
        // Not while the user is on it.
        if (ref.current?.querySelector(':hover, :focus-visible')) return;
        leaveFocus(ref.current);
        onClose();
      },
      message.takesFocus ? LONG_DURATION_MS : DURATION_MS
    );
    return () => clearInterval(timer);
  }, [message, onClose]);

  return (
    <div ref={ref} role="status" className={styles.region}>
      {message && (
        <div className={styles.toast}>
          <span id={textId} className={styles.text}>
            {message.text}
          </span>
          {onUndo && (
            <Button
              ref={undoRef}
              appearance="ghost"
              size="sm"
              aria-describedby={textId}
              className={styles.undo}
              onClick={() => {
                leaveFocus(ref.current);
                onUndo();
                onClose();
              }}
            >
              Undo
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** The button is about to disappear: the focus must not go back to the top of the document. */
function leaveFocus(region: HTMLElement | null) {
  if (!region?.contains(document.activeElement)) return;
  // A modal dialog keeps the focus for itself.
  const target =
    region.closest('dialog')?.querySelector<HTMLElement>('[tabindex="0"]') ?? document.querySelector('main');
  target?.focus({ preventScroll: true });
}
