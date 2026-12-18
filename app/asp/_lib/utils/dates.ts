import type { DayOfWeek } from '@/asp/_lib/engine/types';

const MS_PER_DAY = 86_400_000;
const WEEKDAY_NAMES: (DayOfWeek | null)[] = [null, 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', null];

export function todayInTimeZone(timeZone: string, now = new Date()): string {
  try {
    // en-CA formats as YYYY-MM-DD
    return new Intl.DateTimeFormat('en-CA', { timeZone }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

/**
 * A moment as the program's clock shows it (Dec 18, 2026, 1:42 PM), the same on the server and
 * in any browser.
 */
export function formatInTimeZone(value: string, timeZone: string, withYear = true): string {
  const options: Intl.DateTimeFormatOptions = {
    month: 'short',
    day: 'numeric',
    ...(withYear ? { year: 'numeric' } : {}),
    hour: 'numeric',
    minute: '2-digit',
  };
  try {
    return new Intl.DateTimeFormat('en-US', { ...options, timeZone }).format(new Date(value));
  } catch {
    return new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(
      new Date(value)
    );
  }
}

// Calendar dates are handled in UTC, so neither the server's time zone nor a
// clock change can move one.
function toUtc(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

/** The weekday of a YYYY-MM-DD date, or null on a weekend. */
export function weekdayOf(date: string): DayOfWeek | null {
  return WEEKDAY_NAMES[new Date(toUtc(date)).getUTCDay()] ?? null;
}

/** Whole calendar days from one date to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / MS_PER_DAY);
}

/** Age in whole years on a date. */
export function ageOn(birthDate: string, date: string): number {
  const years = Number(date.slice(0, 4)) - Number(birthDate.slice(0, 4));
  return date.slice(5) < birthDate.slice(5) ? years - 1 : years;
}

/** The Monday of a date's week. */
export function startOfWeek(date: string): string {
  return addDays(date, -((new Date(toUtc(date)).getUTCDay() + 6) % 7));
}

export function addDays(date: string, days: number): string {
  return new Date(toUtc(date) + days * MS_PER_DAY).toISOString().slice(0, 10);
}
