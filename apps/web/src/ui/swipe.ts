import type { RefObject } from 'react';
import { useEffect, useEffectEvent, useSyncExternalStore } from 'react';

/** Movement that tells a swipe from a tap. */
const SLOP = 10;
/** A swipe goes at least this many times further sideways than up or down; anything else is left to the scroll. */
const MIN_SLOPE = 1.5;
/** Where the phone has its own gestures, such as going back. */
const EDGE = 32;
/** How far to go for the release to act: a share of the width, within what a thumb does on purpose and with ease. */
const THRESHOLD = { share: 0.3, min: 80, max: 120 };

export type SwipeDirection = 'left' | 'right';

export type SwipeMove = {
  /** In pixels, negative to the left. */
  offset: number;
  /** Releasing now acts. */
  isReached: boolean;
  /** Where the finger went down, from the top of the element. */
  startY: number;
};

export type SwipeHandlers = {
  /**
   * The only direction to follow, both by default. The browser then keeps the other one, and so does the content that
   * can still scroll sideways under the finger.
   */
  only?: SwipeDirection;
  onMove: (move: SwipeMove) => void;
  /** Always follows `onMove`. @param direction `null` when nothing must happen */
  onEnd: (direction: SwipeDirection | null) => void;
};

/**
 * Follows the horizontal swipes of a single finger or pen on an element, whose `touch-action` must leave them to the
 * page. No click comes out of a swipe, and none starts on a slider.
 * @returns stops it
 */
export function trackSwipes(element: HTMLElement, { only, onMove, onEnd }: SwipeHandlers): () => void {
  const listeners = new AbortController();
  let cancel: (() => void) | null = null;
  /** From a swipe, even aborted, to the next time a finger goes down. */
  let swallowsClick = false;
  let isSwiping = false;

  const start = (down: PointerEvent) => {
    if (!down.isPrimary) return;
    swallowsClick = false;
    if (down.pointerType === 'mouse' || down.button !== 0) return;
    // It follows the finger itself.
    if ((down.target as Element).closest('[role="slider"]')) return;
    if (down.clientX < EDGE || down.clientX > window.innerWidth - EDGE) return;

    const gesture = new AbortController();
    let swipe: { threshold: number; startY: number } | null = null;

    const end = (direction: SwipeDirection | null) => {
      gesture.abort();
      cancel = null;
      isSwiping = false;
      if (swipe) onEnd(direction);
    };
    cancel = () => end(null);

    const measure = (event: PointerEvent) => {
      const x = event.clientX - down.clientX;
      const y = event.clientY - down.clientY;
      if (!swipe) {
        if (Math.hypot(x, y) < SLOP) return null;
        if (Math.abs(x) < Math.abs(y) * MIN_SLOPE) {
          end(null);
          return null;
        }
        swallowsClick = true;
        if (only && (only !== (x > 0 ? 'right' : 'left') || canScroll(down.target as Element, element, only))) {
          end(null);
          return null;
        }
        const { top, width } = element.getBoundingClientRect();
        const { share, min, max } = THRESHOLD;
        swipe = {
          threshold: Math.min(Math.max(width * share, min), max),
          startY: down.clientY - top,
        };
        isSwiping = true;
        // A pen can leave the window.
        element.setPointerCapture(down.pointerId);
      }
      // Nothing within the slop, so that coming back does not show the other action.
      const offset = x - Math.max(-SLOP, Math.min(x, SLOP));
      const isReached = Math.abs(offset) >= swipe.threshold && Math.abs(x) >= Math.abs(y);
      return { offset, isReached, startY: swipe.startY };
    };

    const options = { capture: true, signal: gesture.signal };
    document.addEventListener(
      'pointermove',
      (event) => {
        if (event.pointerId !== down.pointerId) return;
        const move = measure(event);
        if (move) onMove(move);
      },
      options
    );
    document.addEventListener(
      'pointerup',
      (event) => {
        if (event.pointerId !== down.pointerId) return;
        const move = swipe && measure(event);
        end(move?.isReached ? (move.offset > 0 ? 'right' : 'left') : null);
      },
      options
    );
    // The browser scrolls or zooms instead, or another finger comes down, anywhere.
    for (const type of ['pointercancel', 'pointerdown'] as const) document.addEventListener(type, cancel, options);
    if (down.pointerType === 'pen') {
      // Like a mouse, a pen drags links and selects text.
      for (const type of ['dragstart', 'selectstart']) {
        document.addEventListener(type, (event) => event.preventDefault(), options);
      }
    }
  };

  element.addEventListener('pointerdown', start, { signal: listeners.signal });
  element.addEventListener(
    'click',
    (event) => {
      // The keyboard clicks without any pointer.
      if (!swallowsClick || event.detail === 0) return;
      event.preventDefault();
      event.stopPropagation();
    },
    { capture: true, signal: listeners.signal }
  );

  if (only) {
    // Where `touch-action` lets the content scroll sideways, the browser would take over even with nothing to scroll.
    element.addEventListener(
      'touchmove',
      (event) => {
        if (isSwiping && event.cancelable) event.preventDefault();
      },
      { passive: false, signal: listeners.signal }
    );
  }

  return () => {
    cancel?.();
    listeners.abort();
  };
}

/** Whether something from `target` up to `container` has more to show when the finger goes in that direction. */
function canScroll(target: Element, container: Element, direction: SwipeDirection): boolean {
  for (let element: Element | null = target; element && element !== container; element = element.parentElement) {
    const range = element.scrollWidth - element.clientWidth;
    if (range < 1) continue;
    const { overflowX, direction: textDirection } = getComputedStyle(element);
    if (overflowX !== 'auto' && overflowX !== 'scroll') continue;
    // From right to left, the position goes from 0 down to minus the range.
    const hiddenOnLeft = textDirection === 'rtl' ? range + element.scrollLeft : element.scrollLeft;
    if ((direction === 'right' ? hiddenOnLeft : range - hiddenOnLeft) >= 1) return true;
  }
  return false;
}

/**
 * `trackSwipes` for as long as the component is there, except when the page is zoomed: a finger then moves around it in
 * every direction.
 * @returns whether swipes are followed, for the `touch-action`
 */
export function useSwipes(
  ref: RefObject<HTMLElement | null>,
  { isEnabled = true, only, onMove, onEnd }: SwipeHandlers & { isEnabled?: boolean }
): boolean {
  const isZoomed = useSyncExternalStore(subscribeToZoom, isPageZoomed);
  const isActive = isEnabled && !isZoomed;
  const move = useEffectEvent(onMove);
  const end = useEffectEvent(onEnd);

  useEffect(() => {
    if (!ref.current || !isActive) return;
    return trackSwipes(ref.current, { only, onMove: (swipe) => move(swipe), onEnd: (direction) => end(direction) });
  }, [ref, isActive, only]);

  return isActive;
}

function subscribeToZoom(listener: () => void) {
  window.visualViewport?.addEventListener('resize', listener);
  return () => window.visualViewport?.removeEventListener('resize', listener);
}

function isPageZoomed() {
  return (window.visualViewport?.scale ?? 1) > 1.01;
}
