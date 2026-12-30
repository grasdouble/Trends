import type { Repository } from '@grasdouble/trends_core';

import { GitHubIcon } from '../ui/GitHubIcon.tsx';
import styles from './GitHubLink.module.css';

export type GitHubLinkProps = {
  repository: Pick<Repository, 'fullName' | 'url'>;
  className?: string;
};

/** Icon next to the name of a repository, which opens its page in the app. */
export function GitHubLink({ repository: { fullName, url }, className = '' }: GitHubLinkProps) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      title="Open on GitHub"
      aria-label={`Open ${fullName} on GitHub`}
      className={`${styles.link} ${className}`}
    >
      <GitHubIcon />
    </a>
  );
}
