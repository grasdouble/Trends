import { gainOf, TREND_WINDOWS } from '@grasdouble/trends_core';

import type { CurrentRepository } from '../data/current-repositories.ts';
import { formatAcceleration, formatCompact, formatInteger, formatScore, WINDOW_LABELS } from '../format.ts';
import styles from './RepositoryFigures.module.css';
import { StarChart } from './StarChart.tsx';

export type RepositoryFiguresProps = {
  repository: CurrentRepository;
  /** Date-time of the data the figures come from. */
  collectedAt: string;
};

/** Star curve, then gain and **Trend score** of each **Window**, then what makes the repository **Emerging**. */
export function RepositoryFigures({ repository, collectedAt }: RepositoryFiguresProps) {
  const { stars, dailyStars = [], trends = {}, emerging } = repository;
  const windows = TREND_WINDOWS.flatMap((window) => {
    const trend = trends[window];
    // Data published before the curve existed only has the gain of the windows where the repository is trending.
    if (!trend && dailyStars.length === 0) return [];
    return { window, gain: trend?.gain ?? gainOf(dailyStars, window), score: trend?.score };
  });
  return (
    <>
      <p className={styles.total}>
        <strong>{formatInteger(stars)}</strong> stars in total
      </p>
      {dailyStars.length > 0 && <StarChart dailyStars={dailyStars} collectedAt={collectedAt} />}
      {windows.length > 0 && (
        <table className={styles.windows}>
          <thead>
            <tr>
              <th scope="col">Window</th>
              <th scope="col">Stars gained</th>
              <th scope="col">Trend score</th>
            </tr>
          </thead>
          <tbody>
            {windows.map(({ window, gain, score }) => (
              <tr key={window}>
                <th scope="row">{WINDOW_LABELS[window]}</th>
                <td>+{formatInteger(gain)}</td>
                <td>
                  {score === undefined ? (
                    <span className={styles.none}>Not trending</span>
                  ) : (
                    <strong className={styles.score}>{formatScore(score)}</strong>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {emerging && (
        <dl className={styles.emerging}>
          <div>
            <dt>Emerging, acceleration</dt>
            <dd className={styles.score}>{formatAcceleration(emerging.acceleration)}</dd>
          </div>
          <div>
            <dt>Last 7 days</dt>
            <dd>+{formatInteger(emerging.gain)}</dd>
          </div>
          <div title="Median of the stars gained in each of up to 8 previous weeks">
            <dt>Usual week</dt>
            <dd>+{formatCompact(emerging.usual)}</dd>
          </div>
        </dl>
      )}
    </>
  );
}
