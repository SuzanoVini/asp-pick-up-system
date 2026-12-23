import { addDays, format, parseISO, startOfWeek } from 'date-fns';
import type { DayFacts } from '@/asp/_components/dashboard/rule-summary';
import { computeAttendance } from '@/asp/_lib/engine/compute-attendance';
import type { AttendanceResult, AttendanceStatus } from '@/asp/_lib/engine/types';
import { loadSettings } from '@/asp/_lib/settings/load';
import { getManualOverridesOn } from '@/asp/_lib/supabase/attendance';
import { getGuardiansByName } from '@/asp/_lib/supabase/guardians';
import { getSeatsForDate } from '@/asp/_lib/supabase/route-stops';
import { createClient } from '@/asp/_lib/supabase/server';
import { todayInTimeZone } from '@/asp/_lib/utils/dates';
import { loadAttendanceInput } from './loadAttendanceDay';
import { toOverride } from './rows';

/** Monday to Friday of the week a date falls in. */
export function weekDays(date: string): string[] {
  const monday = startOfWeek(parseISO(date), { weekStartsOn: 1 });
  return [0, 1, 2, 3, 4].map((offset) => format(addDays(monday, offset), 'yyyy-MM-dd'));
}

/**
 * The chosen day's attendance and each child's status on each weekday of its week, from one read,
 * so the dashboard's counts and the grid always agree. Also who is seated, and the parents (for siblings).
 */
export async function loadAttendanceWeek(requestedDate: string | undefined) {
  const supabase = await createClient();
  // The page's one settings read, shared with its title.
  const settings = await loadSettings();
  const date = requestedDate ?? todayInTimeZone(settings.timezone);
  const days = weekDays(date);
  const dates = days.includes(date) ? days : [...days, date];
  const [{ calendarRules, on: rowsOn }, saved, seats, parents] = await Promise.all([
    loadAttendanceInput(supabase, settings),
    getManualOverridesOn(supabase, dates),
    getSeatsForDate(supabase, date),
    getGuardiansByName(supabase),
  ]);
  const on = (day: string): AttendanceResult[] =>
    computeAttendance({
      ...rowsOn(day).input,
      date: day,
      overrides: saved.filter((row) => row.date === day).map(toOverride),
    });
  const statuses = new Map<string, AttendanceStatus[]>();
  /** Each child's days as the engine worked them out, for the rules summary. */
  const weekOf = new Map<string, DayFacts[]>();
  for (const [index, day] of days.entries()) {
    for (const result of on(day)) {
      // Someone who starts or leaves mid-week isn't listed on the other days.
      const week = statuses.get(result.studentId) ?? days.map(() => 'N' as const);
      statuses.set(result.studentId, week.with(index, result.status));
      const facts: DayFacts = {
        date: day,
        scheduled: result.scheduledStatus,
        applied: result.appliedRules,
        status: result.status,
        setByHand: result.isManualOverride,
      };
      weekOf.set(result.studentId, [...(weekOf.get(result.studentId) ?? []), facts]);
    }
  }
  return {
    ...rowsOn(date).rows,
    settings,
    date,
    days,
    statuses,
    weekOf,
    results: on(date),
    seats,
    parents,
    calendarRules,
    today: todayInTimeZone(settings.timezone),
  };
}
