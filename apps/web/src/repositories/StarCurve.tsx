import type { TrendWindow } from '@grasdouble/trends_core';
import { WINDOW_DAYS } from '@grasdouble/trends_core';

import { formatDay, formatInteger } from '../format.ts';
import { listCurveDays } from './curve-days.ts';
import styles from './StarCurve.module.css';

/** In the units of the drawing, where a day is 1 wide. */
const HEIGHT = 24;
/** On the right of each bar. */
export const GAP = 0.25;
/** A day with a single star must differ from a day without any. */
const MIN_BAR_HEIGHT = 1;
/** Room for the line under the days, thicker under the highlighted ones: the color alone would not be enough. */
const BASE_HEIGHT = 1.5;

export type StarCurveProps = {
  /** One count per day, oldest first, up to the last complete day before the collection. */
  dailyStars: readonly number[];
  /** ISO 8601 date-time. */
  collectedAt: string;
  /** Highlights its days. */
  window?: TrendWindow;
  /** Sizes it; as on a card by default. */
  className?: string;
};

/** New stars per day. To be replaced by https://github.com/grasdouble/Lufa-Design-System/issues/147 */
export function StarCurve({ dailyStars, collectedAt, window, className = styles.compact }: StarCurveProps) {
  const max = Math.max(...dailyStars);
  const firstHighlighted = window ? dailyStars.length - WINDOW_DAYS[window] : dailyStars.length;
  const bars = (from: number, to: number) => {
    let path = '';
    for (let day = Math.max(0, from); day < to; day++) {
      const stars = dailyStars[day] ?? 0;
      if (stars <= 0) continue;
      const height = Math.max(MIN_BAR_HEIGHT, (stars / max) * HEIGHT);
      path += `M${day} ${HEIGHT}h${1 - GAP}v-${height.toFixed(2)}h${GAP - 1}z`;
    }
    return path;
  };

  return (
    <svg
      role="img"
      className={`${styles.curve} ${className}`}
      viewBox={`0 0 ${dailyStars.length - GAP} ${HEIGHT + BASE_HEIGHT}`}
      preserveAspectRatio="none"
    >
      <title>{describe(dailyStars, max, collectedAt)}</title>
      <path className={styles.other} d={bars(0, firstHighlighted)} />
      <rect className={styles.other} y={HEIGHT} width={dailyStars.length - GAP} height={BASE_HEIGHT / 3} />
      <path className={styles.highlighted} d={bars(firstHighlighted, dailyStars.length)} />
      {window && (
        <rect
          className={styles.highlighted}
          x={Math.max(0, firstHighlighted)}
          y={HEIGHT}
          width={WINDOW_DAYS[window] - GAP}
          height={BASE_HEIGHT}
        />
      )}
    </svg>
  );
}

function describe(dailyStars: readonly number[], max: number, collectedAt: string): string {
  const days = listCurveDays(dailyStars.length, collectedAt);
  const dayAt = (index: number) => formatDay(days[index]!, 'short');
  const total = dailyStars.reduce((sum, stars) => sum + stars, 0);
  const range = `New stars per day from ${dayAt(0)} to ${dayAt(dailyStars.length - 1)}: ${formatInteger(total)} in total`;
  return max > 0 ? `${range}, at most ${formatInteger(max)} on ${dayAt(dailyStars.indexOf(max))}` : range;
}
