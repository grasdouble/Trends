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
  onMove: (move: SwipeMove) => void;
  /** Always follows `onMove`. @param direction `null` when nothing must happen */
  onEnd: (direction: SwipeDirection | null) => void;
};

/**
 * Follows the horizontal swipes of a single finger or pen on an element, whose `touch-action` must leave them to the
 * page. No click comes out of a swipe.
 * @returns stops it
 */
export function trackSwipes(element: HTMLElement, { onMove, onEnd }: SwipeHandlers): () => void {
  const listeners = new AbortController();
  let cancel: (() => void) | null = null;
  /** From a swipe, even aborted, to the next time a finger goes down. */
  let swallowsClick = false;

  const start = (down: PointerEvent) => {
    if (!down.isPrimary) return;
    swallowsClick = false;
    if (down.pointerType === 'mouse' || down.button !== 0) return;
    if (down.clientX < EDGE || down.clientX > window.innerWidth - EDGE) return;

    const gesture = new AbortController();
    let swipe: { threshold: number; startY: number } | null = null;

    const end = (direction: SwipeDirection | null) => {
      gesture.abort();
      cancel = null;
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
        const { top, width } = element.getBoundingClientRect();
        const { share, min, max } = THRESHOLD;
        swipe = {
          threshold: Math.min(Math.max(width * share, min), max),
          startY: down.clientY - top,
        };
        swallowsClick = true;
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

  return () => {
    cancel?.();
    listeners.abort();
  };
}
