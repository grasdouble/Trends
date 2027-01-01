import type { TrendWindow } from '@grasdouble/trends_core';

export const WINDOW_LABELS: Readonly<Record<TrendWindow, string>> = {
  '24h': '24h',
  '7d': '7 days',
  '14d': '14 days',
  '30d': '1 month',
};

/** Short, to leave room for the star curve next to it. */
export const GAIN_LABELS: Readonly<Record<TrendWindow, string>> = {
  '24h': '24h gain',
  '7d': '7-day gain',
  '14d': '14-day gain',
  '30d': '1-month gain',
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
const fullDayFormat = new Intl.DateTimeFormat('en', { dateStyle: 'full', timeZone: 'UTC' });
const monthFormat = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const timeFormat = new Intl.DateTimeFormat('en', { timeStyle: 'short' });

export const formatInteger = (value: number) => integerFormat.format(value);
export const formatCompact = (value: number) => compactFormat.format(value);
export const formatScore = (value: number) => scoreFormat.format(value);
export const formatAcceleration = (value: number) => `×${formatScore(value)}`;
export const formatDateTime = (date: Date) => dateFormat.format(date);
export const formatTime = (date: Date) => timeFormat.format(date);

const DAY_FORMATS = { full: fullDayFormat, medium: dayFormat, short: shortDayFormat };

/** @param day `YYYY-MM-DD` */
export const formatDay = (day: string, length: keyof typeof DAY_FORMATS = 'medium') =>
  DAY_FORMATS[length].format(new Date(day));

/** @param month `YYYY-MM` */
export const formatMonth = (month: string) => monthFormat.format(new Date(month));

/** The day it is for the user, as `YYYY-MM-DD`. */
export function currentDay(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const DAY_MS = 86_400_000;
const ageFormat = new Intl.RelativeTimeFormat('en');

/**
 * Age of a day at the time of the collection, not at the current one.
 * @param day `YYYY-MM-DD`
 * @param collectedAt ISO 8601 date-time
 */
export function formatAge(day: string, collectedAt: string): string {
  const days = Math.floor((Date.parse(collectedAt.slice(0, 10)) - Date.parse(day)) / DAY_MS);
  // A push during the collection can be later than its start.
  if (days <= 0) return 'today';
  if (days < 61) return ageFormat.format(-days, 'day');
  if (days < 730) return ageFormat.format(-Math.floor((days * 12) / 365), 'month');
  return ageFormat.format(-Math.floor(days / 365), 'year');
}

/** @param license see `RepositoryDetails` */
export function formatLicense(license: string | null): string {
  if (license === null) return 'No license';
  // One that GitHub does not recognize.
  return license === 'Other' ? 'Other license' : license;
}

export function formatCount(count: number, singular: string, plural: string): string {
  return `${formatInteger(count)} ${count === 1 ? singular : plural}`;
}
