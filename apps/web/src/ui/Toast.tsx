import { useEffect } from 'react';

import { Button } from '@grasdouble/lufa_design-system';

import styles from './Toast.module.css';

const DURATION_MS = 7_000;

export type ToastMessage = {
  text: string;
  onUndo?: () => void;
};

export type ToastProps = {
  /** A new object restarts the timer, even with the same text. */
  message: ToastMessage | null;
  onClose: () => void;
};

/** Always rendered, so that its live region announces messages. To be replaced by https://github.com/grasdouble/Lufa-Design-System/issues/131 */
export function Toast({ message, onClose }: ToastProps) {
  const onUndo = message?.onUndo;
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(onClose, DURATION_MS);
    return () => clearTimeout(timer);
  }, [message, onClose]);

  return (
    <div role="status" className={styles.region}>
      {message && (
        <div className={styles.toast}>
          <span className={styles.text}>{message.text}</span>
          {onUndo && (
            <Button
              appearance="ghost"
              size="sm"
              onClick={() => {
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
