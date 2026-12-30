import type { ReactNode } from 'react';

import { Link } from '@grasdouble/lufa_design-system';

export type OverlayLinkProps = {
  href: string;
  /** Opens the page of this address over the current one. */
  onOpen: () => void;
  className?: string;
  'aria-label'?: string;
  children: ReactNode;
};

export function OverlayLink({ onOpen, ...props }: OverlayLinkProps) {
  return (
    <Link
      {...props}
      onClick={(event) => {
        // Another tab or window: the browser opens the address.
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        // Safari does not focus a link when it is tapped, and the focus comes back here once the page is closed.
        event.currentTarget.focus({ preventScroll: true });
        onOpen();
      }}
    />
  );
}
