import type { ReactNode } from 'react';
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react';

import type { IconName } from '@grasdouble/lufa_design-system';
import { Icon } from '@grasdouble/lufa_design-system';

import type { ListLayout } from '../storage/storage.ts';
import type { SwipeDirection, SwipeMove } from './swipe.ts';
import { focusNeighbor } from './focus-neighbor.ts';
import { trackSwipes } from './swipe.ts';
import styles from './SwipeableRepository.module.css';

/** What a swipe does; `saved` tells that there is nothing to do. */
type SwipeAction = 'save' | 'saved' | 'dismiss';

const ACTIONS: Readonly<Record<SwipeAction, { label: string; icon: IconName }>> = {
  save: { label: 'Save', icon: 'heart' },
  saved: { label: 'Saved', icon: 'check' },
  dismiss: { label: 'Dismiss', icon: 'eye-off' },
};

/** A swipe that does nothing resists: enough to read why. */
const MAX_SAVED_OFFSET = 72;

export type SwipeableRepositoryProps = {
  layout: ListLayout;
  isSaved: boolean;
  onSave: () => void;
  onDismiss: () => void;
  /** The card. */
  children: ReactNode;
};

/** On a touch screen, a swipe to the right saves and one to the left dismisses. The card keeps buttons for both. */
export function SwipeableRepository({ layout, isSaved, onSave, onDismiss, children }: SwipeableRepositoryProps) {
  const ref = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  /** Kept after the swipe, to stay readable while the card comes back. */
  const [feedback, setFeedback] = useState<{ action: SwipeAction; isReached: boolean; startY: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const isZoomed = useSyncExternalStore(subscribeToZoom, isPageZoomed);

  const move = useEffectEvent(({ offset, isReached, startY }: SwipeMove) => {
    const action = offset < 0 ? 'dismiss' : isSaved ? 'saved' : 'save';
    const shown = action === 'saved' ? Math.min(offset / 2, MAX_SAVED_OFFSET) : offset;
    if (surfaceRef.current) surfaceRef.current.style.transform = `translateX(${shown}px)`;
    const next = { action, isReached: isReached && action !== 'saved', startY } as const;
    setIsDragging(true);
    setFeedback((current) =>
      current?.action === next.action && current.isReached === next.isReached && current.startY === startY
        ? current
        : next
    );
  });

  const end = useEffectEvent((direction: SwipeDirection | null) => {
    if (surfaceRef.current) surfaceRef.current.style.transform = '';
    setIsDragging(false);
    if (direction === 'right' && !isSaved) onSave();
    if (direction === 'left') {
      if (ref.current?.contains(document.activeElement)) focusNeighbor(ref.current);
      onDismiss();
    }
  });

  useEffect(() => {
    if (!ref.current || isZoomed) return;
    return trackSwipes(ref.current, { onMove: (swipe) => move(swipe), onEnd: (direction) => end(direction) });
  }, [isZoomed]);

  const className = [
    styles.item,
    layout === 'cards' && styles.card,
    !isZoomed && styles.swipeable,
    isDragging && styles.dragging,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div ref={ref} className={className}>
      {feedback && (
        <div
          aria-hidden="true"
          className={`${styles.feedback} ${styles[feedback.action]} ${feedback.isReached ? styles.reached : ''}`}
        >
          <span
            className={styles.label}
            // Beside the finger: the middle of a tall card can be out of the screen.
            style={{ top: `clamp(1.375rem, ${feedback.startY}px, calc(100% - 1.375rem))` }}
          >
            <Icon name={ACTIONS[feedback.action].icon} size="sm" />
            {ACTIONS[feedback.action].label}
          </span>
        </div>
      )}
      <div ref={surfaceRef} className={styles.surface}>
        {children}
      </div>
    </div>
  );
}

function subscribeToZoom(listener: () => void) {
  window.visualViewport?.addEventListener('resize', listener);
  return () => window.visualViewport?.removeEventListener('resize', listener);
}

/** After a pinch, a finger moves around the page in every direction: swipes would be in the way. */
function isPageZoomed() {
  return (window.visualViewport?.scale ?? 1) > 1.01;
}
