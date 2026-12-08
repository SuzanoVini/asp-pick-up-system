import type { Db } from '@/lib/supabase/db';
import { todayInTimeZone } from '@/lib/utils/dates';
import type { AttendanceResult } from '../engine/types';
import { loadAttendanceDay } from '../services/attendance/loadAttendanceDay';

/** Calculates a day's attendance, and saves it unless the day is over. */
export async function materializeAttendanceForDate(
  supabase: Db,
  date: string
): Promise<AttendanceResult[]> {
  const { results, settings } = await loadAttendanceDay(supabase, date);
  if (date < todayInTimeZone(settings.timezone)) {
    return results;
  }

  const { error } = await supabase.rpc('asp_save_attendance', {
    p_date: date,
    p_rows: results.map((result) => ({
      student_id: result.studentId,
      status: result.status,
      dismissal_time: result.dismissalTime,
      needs_booster: result.needsBooster,
      applied_rule_ids: result.appliedRules,
    })),
  });
  if (error) {
    throw error;
  }

  return results;
}
