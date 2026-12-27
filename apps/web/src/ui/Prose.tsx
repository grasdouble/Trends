import type { ComponentPropsWithRef } from 'react';

import styles from './Prose.module.css';

/** Styles raw HTML and keeps it within its box. To be replaced by https://github.com/grasdouble/Lufa-Design-System/issues/134 */
export function Prose(props: Omit<ComponentPropsWithRef<'div'>, 'className'>) {
  return <div {...props} className={styles.prose} />;
}
