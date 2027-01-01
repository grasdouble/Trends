import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';
import { useState } from 'react';

import { Accordion } from '@grasdouble/lufa_design-system';

import { formatCount, formatDay, formatInteger } from '../format.ts';
import { listCurveDays } from '../repositories/curve-days.ts';
import { GAP, StarCurve } from '../repositories/StarCurve.tsx';
import styles from './StarChart.module.css';

export type StarChartProps = {
  /** One count per day, oldest first, up to the last complete day before the collection. Not empty. */
  dailyStars: readonly number[];
  /** ISO 8601 date-time. */
  collectedAt: string;
};

/** The star curve with its scale and every value, and the one of a day on hover, touch or focus. To be replaced by https://github.com/grasdouble/Lufa-Design-System/issues/155 */
export function StarChart({ dailyStars, collectedAt }: StarChartProps) {
  const days = listCurveDays(dailyStars.length, collectedAt);
  const max = Math.max(...dailyStars);
  const total = dailyStars.reduce((sum, stars) => sum + stars, 0);
  const ticks = [days[0]!, days[days.length >> 1]!, days.at(-1)!];
  return (
    <figure className={styles.figure}>
      <SelectableDays
        // Other data has other days.
        key={collectedAt}
        days={days}
        dailyStars={dailyStars}
        title={`New stars per day: ${formatInteger(total)} in ${formatCount(days.length, 'day', 'days')}`}
      >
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
      </SelectableDays>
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

type SelectableDaysProps = {
  /** As `YYYY-MM-DD`, oldest first. */
  days: readonly string[];
  /** One count per day. */
  dailyStars: readonly number[];
  /** Gives way to the selected day. */
  title: string;
  /** The chart, which a selection does not render again. */
  children: ReactNode;
};

function SelectableDays({ days, dailyStars, title, children }: SelectableDaysProps) {
  const [selected, setSelected] = useState<number | null>(null);
  const last = days.length - 1;
  /** In days, gap after the last bar left out. */
  const width = days.length - GAP;
  /** A slider always has a value: the arrow keys start from the last day. */
  const current = selected ?? last;
  const value = `${formatDay(days[current]!)}: ${formatCount(dailyStars[current]!, 'new star', 'new stars')}`;

  const selectPointed = (event: PointerEvent<HTMLElement>) => {
    // Without a button, a pen only hovers.
    if (!event.isPrimary || (event.pointerType !== 'mouse' && event.buttons === 0)) return;
    const chart = event.currentTarget.getBoundingClientRect();
    // Each day takes half of the gap on both sides of its bar.
    const day = Math.floor(((event.clientX - chart.left) / chart.width) * width + GAP / 2);
    // A finger can go past the sides.
    setSelected(Math.max(0, Math.min(day, last)));
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const target = findKeyTarget(event.key, current, last);
    if (target === undefined) return;
    event.preventDefault();
    setSelected(target);
  };

  return (
    <>
      <figcaption className={styles.caption}>
        <span className={selected === null ? undefined : styles.replaced}>{title}</span>
        {selected !== null && (
          // The slider tells it.
          <span aria-hidden="true" className={styles.value}>
            {value}
          </span>
        )}
      </figcaption>
      <div className={styles.chart}>
        {children}
        <div
          role="slider"
          tabIndex={0}
          aria-label="New stars of a day"
          aria-valuemin={0}
          aria-valuemax={last}
          aria-valuenow={current}
          aria-valuetext={value}
          className={styles.slider}
          onPointerDown={selectPointed}
          onPointerMove={selectPointed}
          // A finger that slid does not give the focus, whose loss ends the selection.
          onPointerUp={(event) => event.currentTarget.focus({ preventScroll: true })}
          onPointerLeave={(event) => {
            if (event.pointerType === 'mouse') setSelected(null);
          }}
          // The browser scrolls instead.
          onPointerCancel={() => setSelected(null)}
          onFocus={() => setSelected((previous) => previous ?? last)}
          onBlur={() => setSelected(null)}
          onKeyDown={handleKeyDown}
        >
          {selected !== null && (
            <div
              className={styles.selected}
              style={{ left: `${((selected - GAP / 2) / width) * 100}%`, width: `${100 / width}%` }}
            />
          )}
        </div>
      </div>
    </>
  );
}

/** Where a key leads from a day, all of them as indexes. */
function findKeyTarget(key: string, day: number, last: number): number | undefined {
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowDown':
      return Math.max(0, day - 1);
    case 'ArrowRight':
    case 'ArrowUp':
      return Math.min(day + 1, last);
    case 'Home':
      return 0;
    case 'End':
      return last;
    default:
      return undefined;
  }
}
