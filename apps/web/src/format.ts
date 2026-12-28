import type { TrendWindow } from '@grasdouble/trends_core';

export const WINDOW_LABELS: Readonly<Record<TrendWindow, string>> = {
  '24h': '24h',
  '7d': '7 days',
  '14d': '14 days',
  '30d': '1 month',
};

const integerFormat = new Intl.NumberFormat('en');
const compactFormat = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const scoreFormat = new Intl.NumberFormat('en', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat('en', {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
// A day is a UTC date, whatever the time zone of the user.
const dayFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });
const shortDayFormat = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const timeFormat = new Intl.DateTimeFormat('en', { timeStyle: 'short' });

export const formatInteger = (value: number) => integerFormat.format(value);
export const formatCompact = (value: number) => compactFormat.format(value);
export const formatScore = (value: number) => scoreFormat.format(value);
export const formatDateTime = (date: Date) => dateFormat.format(date);
export const formatTime = (date: Date) => timeFormat.format(date);

/** @param day `YYYY-MM-DD` */
export const formatDay = (day: string, length: 'medium' | 'short' = 'medium') =>
  (length === 'short' ? shortDayFormat : dayFormat).format(new Date(day));

export function formatCount(count: number, singular: string, plural: string): string {
  return `${formatInteger(count)} ${count === 1 ? singular : plural}`;
}
