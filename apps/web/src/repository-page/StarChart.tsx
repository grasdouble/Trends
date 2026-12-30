import { Accordion } from '@grasdouble/lufa_design-system';

import { formatCount, formatDay, formatInteger } from '../format.ts';
import { listCurveDays } from '../repositories/curve-days.ts';
import { StarCurve } from '../repositories/StarCurve.tsx';
import styles from './StarChart.module.css';

export type StarChartProps = {
  /** One count per day, oldest first, up to the last complete day before the collection. Not empty. */
  dailyStars: readonly number[];
  /** ISO 8601 date-time. */
  collectedAt: string;
};

/** The star curve with its scale and every value. To be replaced by https://github.com/grasdouble/Lufa-Design-System/issues/155 */
export function StarChart({ dailyStars, collectedAt }: StarChartProps) {
  const days = listCurveDays(dailyStars.length, collectedAt);
  const max = Math.max(...dailyStars);
  const total = dailyStars.reduce((sum, stars) => sum + stars, 0);
  const ticks = [days[0]!, days[days.length >> 1]!, days.at(-1)!];
  return (
    <figure className={styles.figure}>
      <figcaption className={styles.caption}>
        New stars per day: {formatInteger(total)} in {formatCount(days.length, 'day', 'days')}
      </figcaption>
      <div className={styles.chart}>
        <div aria-hidden="true" className={styles.scale}>
          {max > 0 && <span>{formatInteger(max)}</span>}
          <span className={styles.zero}>0</span>
        </div>
        <StarCurve dailyStars={dailyStars} collectedAt={collectedAt} className={styles.curve} />
        <div aria-hidden="true" className={styles.days}>
          {ticks.map((day) => (
            <span key={day}>{formatDay(day, 'short')}</span>
          ))}
        </div>
      </div>
      <Accordion summary="Stars of each day" indicator="chevron">
        <table className={styles.values}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">New stars</th>
            </tr>
          </thead>
          <tbody>
            {days
              .map((day, index) => (
                <tr key={day}>
                  <th scope="row">{formatDay(day)}</th>
                  <td>{formatInteger(dailyStars[index]!)}</td>
                </tr>
              ))
              .reverse()}
          </tbody>
        </table>
      </Accordion>
    </figure>
  );
}
