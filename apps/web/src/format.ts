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
const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' });
const timeFormat = new Intl.DateTimeFormat('en', { timeStyle: 'short' });

export const formatInteger = (value: number) => integerFormat.format(value);
export const formatCompact = (value: number) => compactFormat.format(value);
export const formatScore = (value: number) => scoreFormat.format(value);
export const formatDateTime = (date: Date) => dateFormat.format(date);
export const formatTime = (date: Date) => timeFormat.format(date);

export function formatCount(count: number, singular: string, plural: string): string {
  return `${formatInteger(count)} ${count === 1 ? singular : plural}`;
}
