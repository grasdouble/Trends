import type { RankChange } from '@grasdouble/trends_core';
import { VisuallyHidden } from '@grasdouble/lufa_design-system';

import { formatCount, formatDay, formatInteger } from '../format.ts';
import styles from './RankChangeMark.module.css';

export type RankChangeMarkProps = {
  change: RankChange;
  /** Day of the ranking compared with, as `YYYY-MM-DD`. */
  since: string;
};

export function RankChangeMark({ change, since }: RankChangeMarkProps) {
  const { text, className, description } = describe(change, formatDay(since, 'short'));
  return (
    <span className={`${styles.mark} ${className}`} title={description}>
      <span aria-hidden="true">{text}</span>
      <VisuallyHidden>, {description}, </VisuallyHidden>
    </span>
  );
}

function describe(change: RankChange, day: string) {
  if (change === 'new') return { text: 'New', className: styles.new, description: `not in the ranking of ${day}` };
  if (change === 0) return { text: '=', className: styles.same, description: `same rank as on ${day}` };
  const ranks = formatCount(Math.abs(change), 'rank', 'ranks');
  return change > 0
    ? { text: `+${formatInteger(change)}`, className: styles.up, description: `up ${ranks} since ${day}` }
    : { text: formatInteger(change), className: styles.down, description: `down ${ranks} since ${day}` };
}
