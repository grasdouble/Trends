import { useId, useRef } from 'react';

import { Button, Icon } from '@grasdouble/lufa_design-system';

import type { CalendarHandle } from '../ui/Calendar.tsx';
import { formatDay } from '../format.ts';
import { Calendar } from '../ui/Calendar.tsx';
import popoverStyles from '../ui/usePopover.module.css';
import { usePopover } from '../ui/usePopover.ts';
import styles from './DayPicker.module.css';

/** Room left between the calendar and the sides of the window, then the button, in pixels. */
const MARGIN = 8;
const GAP = 4;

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
  const calendarRef = useRef<CalendarHandle>(null);
  const { buttonRef, popoverRef, isOpen, close, onBeforeToggle, onToggle } = usePopover(place);
  const id = useId();
  const days = [null, ...pastDays];
  const index = days.indexOf(value);
  const label = value === null ? `Latest (${formatDay(latestDay, 'short')})` : formatDay(value);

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

  const select = (picked: string) => {
    close();
    const day = picked === latestDay ? null : picked;
    if (day !== value) onChange(day);
  };

  return (
    <div role="group" aria-label="Day" className={styles.picker}>
      {step('Previous day', 'chevron-left', index + 1)}
      <button
        ref={buttonRef}
        type="button"
        popoverTarget={id}
        aria-haspopup="dialog"
        aria-label={`Day: ${label}`}
        className={styles.trigger}
      >
        <span className={styles.label}>{label}</span>
        <Icon name="chevron-down" size="xs" />
      </button>
      <div
        ref={popoverRef}
        id={id}
        popover="auto"
        role="dialog"
        aria-modal="true"
        aria-label="Choose a day"
        className={`${popoverStyles.popover} ${styles.popover}`}
        onBeforeToggle={onBeforeToggle}
        onToggle={(event) => {
          onToggle(event);
          if (event.newState === 'open') calendarRef.current?.focus();
          // The browser only does it for Escape, and not when a tap opened it in Safari.
          else buttonRef.current?.focus({ preventScroll: true });
        }}
      >
        {isOpen && (
          <Calendar ref={calendarRef} days={[latestDay, ...pastDays]} value={value ?? latestDay} onSelect={select} />
        )}
      </div>
      {step('Next day', 'chevron-right', index - 1)}
    </div>
  );
}

/** Under the button, or over it when there is not enough room: the whole month must show. */
function place(popover: HTMLElement, button: HTMLElement) {
  const { bottom, left } = button.getBoundingClientRect();
  const { clientWidth, clientHeight } = document.documentElement;
  // It has no size until it shows.
  popover.style.display = 'block';
  const { offsetWidth, offsetHeight } = popover;
  popover.style.display = '';
  popover.style.left = `${Math.max(MARGIN, Math.min(left, clientWidth - MARGIN - offsetWidth))}px`;
  popover.style.top = `${Math.max(MARGIN, Math.min(bottom + GAP, clientHeight - MARGIN - offsetHeight))}px`;
}
