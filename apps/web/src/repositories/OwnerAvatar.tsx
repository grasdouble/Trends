import { useState } from 'react';

import { ownerAvatarUrl } from './owner-avatar-url.ts';
import styles from './OwnerAvatar.module.css';

const AVATAR_SIZE = 36;

export type OwnerAvatarProps = {
  /** `owner/name` of the repository. */
  fullName: string;
};

/** Decorative: the repository name next to it already says whose it is. */
export function OwnerAvatar({ fullName }: OwnerAvatarProps) {
  const src = ownerAvatarUrl(fullName);
  // Remember the source that failed rather than a flag: another repository gets a new source and tries again.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (failedSrc === src) {
    return <span aria-hidden="true" className={styles.placeholder} />;
  }

  return (
    <img
      src={src}
      alt=""
      width={AVATAR_SIZE}
      height={AVATAR_SIZE}
      loading="lazy"
      referrerPolicy="no-referrer"
      className={styles.avatar}
      onError={() => setFailedSrc(src)}
    />
  );
}
