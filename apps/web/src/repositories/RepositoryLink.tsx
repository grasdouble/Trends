import type { OverlayLinkProps } from '../ui/OverlayLink.tsx';
import { openRepository, repositoryHref } from '../routing.ts';
import { OverlayLink } from '../ui/OverlayLink.tsx';

export type RepositoryLinkProps = Omit<OverlayLinkProps, 'href' | 'onOpen'> & {
  fullName: string;
  /** Past day on display; null for the latest. */
  day?: string | null;
};

/** Opens the page of a repository over the current one. */
export function RepositoryLink({ fullName, day = null, ...props }: RepositoryLinkProps) {
  const location = { fullName, day };
  return <OverlayLink {...props} href={repositoryHref(location)} onOpen={() => openRepository(location)} />;
}
