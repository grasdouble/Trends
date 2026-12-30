import type { ReactNode } from 'react';

import { Link } from '@grasdouble/lufa_design-system';

import { openRepository, repositoryHref } from '../routing.ts';

export type RepositoryLinkProps = {
  fullName: string;
  /** Past day on display; null for the latest. */
  day?: string | null;
  className?: string;
  'aria-label'?: string;
  children: ReactNode;
};

/** Opens the page of a repository over the current one. */
export function RepositoryLink({ fullName, day = null, ...props }: RepositoryLinkProps) {
  const location = { fullName, day };
  return (
    <Link
      {...props}
      href={repositoryHref(location)}
      onClick={(event) => {
        // Another tab or window: the browser opens the address.
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        // Safari does not focus a link when it is tapped, and the focus comes back here once the page is closed.
        event.currentTarget.focus({ preventScroll: true });
        openRepository(location);
      }}
    />
  );
}
