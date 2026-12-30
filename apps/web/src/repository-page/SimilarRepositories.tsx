import type { Repository } from '@grasdouble/trends_core';

import { formatCompact } from '../format.ts';
import { OwnerAvatar } from '../repositories/OwnerAvatar.tsx';
import { RepositoryLink } from '../repositories/RepositoryLink.tsx';
import styles from './SimilarRepositories.module.css';

export type SimilarRepositoriesProps = { repositories: readonly Repository[] };

export function SimilarRepositories({ repositories }: SimilarRepositoriesProps) {
  return (
    <ul className={styles.list}>
      {repositories.map(({ id, fullName, description, language, stars }) => (
        <li key={id} className={styles.item}>
          <OwnerAvatar fullName={fullName} />
          <div className={styles.text}>
            <RepositoryLink fullName={fullName} className={styles.link}>
              {fullName}
            </RepositoryLink>
            {description && <span className={styles.description}>{description}</span>}
            <span className={styles.facts}>
              {language && `${language} · `}
              {formatCompact(stars)} stars
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}
