import { after } from 'next/server';
import { logger } from '@/asp/_lib/logger';
import { loadAttendanceDay } from '@/asp/_lib/services/attendance/loadAttendanceDay';
import type { Db } from '@/asp/_lib/supabase/db';
import {
  createPlan,
  getDraftPlanDates,
  getPlanById,
  getPlanForDate,
} from '@/asp/_lib/supabase/route-plans';
import { getSchoolYears } from '@/asp/_lib/supabase/school-years';
import { getSystemSettings } from '@/asp/_lib/supabase/settings';
import { todayInTimeZone, weekdayOf } from '@/asp/_lib/utils/dates';
import { yearOn } from '@/asp/_lib/utils/school-year';
import { materializeAttendanceForDate, toRows } from './materialize-attendance';

async function startPlan(supabase: Db, date: string) {
  const { results, settings } = await loadAttendanceDay(supabase, date);
  return createPlan(supabase, date, toRows(results), settings.newDayStartsWith === 'last_week');
}

/** A weekday of a school year. In July and August there is nothing to plan. */
export async function hasPickups(supabase: Db, date: string) {
  return weekdayOf(date) !== null && yearOn(await getSchoolYears(supabase), date) !== undefined;
}

interface OpenOptions {
  start?: boolean;
  /**
   * Bring attendance up to date after the page is sent rather than before. Every change that
   * affects attendance already does this itself, so a page only repeats it as a safety net, and
   * waiting for it made every click on the route board slow.
   */
  syncLater?: boolean;
}

/**
 * A day's plan, up to date with attendance. Today's is started if there is none. Another day's is
 * started only on request, so that it doesn't copy last week's seats too soon.
 */
export async function openPlan(supabase: Db, date: string, options: OpenOptions = {}) {
  const [plan, settings] = await Promise.all([
    getPlanForDate(supabase, date),
    getSystemSettings(supabase),
  ]);
  const today = todayInTimeZone(settings.timezone);
  if (date < today) {
    return plan;
  }
  if (plan?.status === 'draft') {
    if (options.syncLater) {
      after(() =>
        materializeAttendanceForDate(supabase, date).catch((error: unknown) =>
          logger.error('Attendance sync failed', error)
        )
      );
    } else {
      await materializeAttendanceForDate(supabase, date);
    }
    return plan;
  }
  if (!plan && (options.start || date === today) && (await hasPickups(supabase, date))) {
    // By id: asking for the date again in the same page would return the answer from before it
    // existed, because Next.js reuses identical requests within one render.
    return getPlanById(supabase, await startPlan(supabase, date));
  }
  return plan;
}

/** Brings plans from today onward up to date after something they depend on has changed. */
export async function recalculatePlans(supabase: Db) {
  try {
    const { timezone } = await getSystemSettings(supabase);
    for (const date of await getDraftPlanDates(supabase, todayInTimeZone(timezone))) {
      await materializeAttendanceForDate(supabase, date);
    }
  } catch (error) {
    // The change itself is saved, and the board and every export recalculate it again.
    logger.error('Plan recalculation failed', error);
  }
}
