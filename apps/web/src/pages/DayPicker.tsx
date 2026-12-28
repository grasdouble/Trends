import { Button } from '@grasdouble/lufa_design-system';

import { formatDay } from '../format.ts';
import styles from './DayPicker.module.css';

export type DayPickerProps = {
  latestDay: string;
  /** Most recent first, without the latest. */
  pastDays: readonly string[];
  /** `null` for the latest. */
  value: string | null;
  onChange: (day: string | null) => void;
};

/** Previous and next skip the days without data. */
export function DayPicker({ latestDay, pastDays, value, onChange }: DayPickerProps) {
  const days = [null, ...pastDays];
  const index = days.indexOf(value);
  const step = (label: string, iconLeft: 'chevron-left' | 'chevron-right', target: number) => {
    const day = days[target];
    return (
      // Not disabled at either end: that would drop the keyboard focus.
      <Button
        appearance="outline"
        variant="neutral"
        size="sm"
        iconLeft={iconLeft}
        aria-label={label}
        aria-disabled={day === undefined}
        onClick={() => day !== undefined && onChange(day)}
      />
    );
  };
  return (
    <div role="group" aria-label="Day" className={styles.picker}>
      {step('Previous day', 'chevron-left', index + 1)}
      <select
        aria-label="Day"
        className={styles.select}
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value || null)}
      >
        {days.map((day) => (
          <option key={day} value={day ?? ''}>
            {day === null ? `Latest (${formatDay(latestDay, 'short')})` : formatDay(day)}
          </option>
        ))}
      </select>
      {step('Next day', 'chevron-right', index - 1)}
    </div>
  );
}
