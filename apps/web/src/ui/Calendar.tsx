import type { KeyboardEvent, Ref } from 'react';
import { useId, useImperativeHandle, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { Button, Icon, Text } from '@grasdouble/lufa_design-system';

import { formatDay, formatMonth } from '../format.ts';
import styles from './Calendar.module.css';

const DAY_MS = 86_400_000;
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export type CalendarHandle = {
  /** Gives the focus to the selected day, or to the last one the keyboard reached. */
  focus: () => void;
};

export type CalendarProps = {
  ref?: Ref<CalendarHandle>;
  /** The days that can be picked, as `YYYY-MM-DD`, most recent first; at least one. */
  days: readonly string[];
  /** One of `days`. */
  value: string;
  /** Also called for the day already selected. */
  onSelect: (day: string) => void;
};

/**
 * One month at a time, out of those with a day to pick. Keeps the Tab key within itself, for a dialog.
 * To be replaced by https://github.com/grasdouble/Lufa-Design-System/issues/157
 */
export function Calendar({ ref, days, value, onSelect }: CalendarProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  /** The day that Tab and the arrow keys start from. */
  const [reachedDay, setReachedDay] = useState(value);

  const months = [...new Set(days.map(monthOf))];
  // A refresh can take its month away.
  const activeDay = months.includes(monthOf(reachedDay)) ? reachedDay : value;
  const month = monthOf(activeDay);
  const monthIndex = months.indexOf(month);

  const focusActiveDay = () => rootRef.current?.querySelector<HTMLElement>('td [tabindex="0"]')?.focus();
  useImperativeHandle(ref, () => ({ focus: focusActiveDay }));

  const handleGridKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const target = findKeyTarget(event.key, activeDay, days, months);
    if (target === undefined) return;
    event.preventDefault();
    flushSync(() => setReachedDay(target));
    focusActiveDay();
  };

  const keepTabInside = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Tab') return;
    const stops = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not([tabindex="-1"])')];
    const [from, to] = event.shiftKey ? [stops[0], stops.at(-1)] : [stops.at(-1), stops[0]];
    if (document.activeElement !== from) return;
    event.preventDefault();
    to?.focus();
  };

  const monthButton = (label: string, iconLeft: 'chevron-left' | 'chevron-right', target: string | undefined) => (
    // Not disabled at either end: that would drop the keyboard focus.
    <Button
      appearance="ghost"
      variant="neutral"
      iconLeft={iconLeft}
      aria-label={label}
      aria-disabled={target === undefined}
      className={styles.monthButton}
      onClick={() => {
        if (target === undefined) return;
        setReachedDay(monthOf(value) === target ? value : (days.find((day) => monthOf(day) === target) ?? value));
      }}
    />
  );

  return (
    <div ref={rootRef} className={styles.calendar} onKeyDown={keepTabInside}>
      <div className={styles.header}>
        {monthButton('Previous month', 'chevron-left', months[monthIndex + 1])}
        <Text id={titleId} variant="body" weight="semibold" aria-live="polite">
          {formatMonth(month)}
        </Text>
        {monthButton('Next month', 'chevron-right', months[monthIndex - 1])}
      </div>
      <table role="grid" aria-labelledby={titleId} className={styles.grid} onKeyDown={handleGridKeyDown}>
        <thead>
          <tr>
            {WEEKDAYS.map((weekday) => (
              <th key={weekday} scope="col" abbr={weekday}>
                {weekday.slice(0, 3)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {listWeeks(month).map((week, weekIndex) => (
            <tr key={weekIndex}>
              {week.map((day, weekday) => {
                if (day === null) return <td key={weekday} />;
                const isAvailable = days.includes(day);
                const isSelected = day === value;
                return (
                  <td key={weekday} aria-selected={isSelected}>
                    <button
                      type="button"
                      // The arrow keys go through the other days too, to tell that they are not available.
                      aria-disabled={!isAvailable}
                      aria-current={isSelected ? 'true' : undefined}
                      aria-label={formatDay(day, 'full')}
                      tabIndex={day === activeDay ? 0 : -1}
                      className={styles.day}
                      onFocus={() => setReachedDay(day)}
                      onClick={() => isAvailable && onSelect(day)}
                    >
                      {Number(day.slice(8))}
                      {isSelected && <Icon name="check" size="xs" className={styles.check} />}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Days and months are strings all along, `YYYY-MM-DD` and `YYYY-MM`, which sort by date. Counting days goes through UTC,
// where they all last 24 hours.

const monthOf = (day: string) => day.slice(0, 7);
const addDays = (day: string, count: number) => new Date(Date.parse(day) + count * DAY_MS).toISOString().slice(0, 10);
/** From 0 for Monday. */
const weekdayOf = (day: string) => (new Date(day).getUTCDay() + 6) % 7;

function lastDayOf(month: string): string {
  const [year = 0, number = 0] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
}

/** From Monday to Sunday, with `null` for the days of the months around. */
function listWeeks(month: string): (string | null)[][] {
  const first = `${month}-01`;
  const offset = weekdayOf(first);
  const length = Number(lastDayOf(month).slice(8));
  return Array.from({ length: Math.ceil((offset + length) / 7) }, (_, week) =>
    Array.from({ length: 7 }, (_, weekday) => {
      const index = week * 7 + weekday - offset;
      return index < 0 || index >= length ? null : addDays(first, index);
    })
  );
}

/** Where a key leads from a day: between the first and the last available ones, in a month that has some. */
function findKeyTarget(
  key: string,
  day: string,
  days: readonly string[],
  months: readonly string[]
): string | undefined {
  const month = monthOf(day);
  const monthIndex = months.indexOf(month);
  const inMonth = (target: string, count: string) => earliest(`${target}-${count}`, lastDayOf(target));
  const targets: Partial<Record<string, string>> = {
    ArrowLeft: addDays(day, -1),
    ArrowRight: addDays(day, 1),
    ArrowUp: addDays(day, -7),
    ArrowDown: addDays(day, 7),
    Home: latest(addDays(day, -weekdayOf(day)), `${month}-01`),
    End: earliest(addDays(day, 6 - weekdayOf(day)), lastDayOf(month)),
    PageUp: inMonth(months[monthIndex + 1] ?? month, day.slice(8)),
    PageDown: inMonth(months[monthIndex - 1] ?? month, day.slice(8)),
  };
  const target = targets[key];
  const newest = days[0];
  const oldest = days.at(-1);
  if (target === undefined || newest === undefined || oldest === undefined) return undefined;
  const reached = earliest(latest(target, oldest), newest);
  if (months.includes(monthOf(reached))) return reached;
  return reached < day ? days.find((other) => other < reached) : days.findLast((other) => other > reached);
}

const earliest = (a: string, b: string) => (a < b ? a : b);
const latest = (a: string, b: string) => (a > b ? a : b);
