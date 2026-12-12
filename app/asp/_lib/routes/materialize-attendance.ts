import type { Db } from '@/asp/_lib/supabase/db';
import { todayInTimeZone } from '@/asp/_lib/utils/dates';
import type { AttendanceResult, ManualOverride } from '../engine/types';
import { loadAttendanceDay } from '../services/attendance/loadAttendanceDay';

export function toRows(results: AttendanceResult[]) {
  return results.map((result) => ({
    student_id: result.studentId,
    status: result.status,
    dismissal_time: result.dismissalTime,
    needs_booster: result.needsBooster,
    applied_rule_ids: result.appliedRules,
    is_manual: result.isManualOverride,
    manual_time: result.manualTime,
    is_outside_program: result.reason !== null,
  }));
}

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
    p_rows: toRows(results),
  });
  if (error) {
    throw error;
  }

  return results;
}

export interface AttendanceChange {
  date: string;
  studentId: string;
  /** Null returns the child to automatic. */
  manual: Pick<ManualOverride, 'status' | 'dismissalTime'> | null;
}

/** Changes one child's status, time and seat, all or nothing. */
export async function changeAttendance(supabase: Db, change: AttendanceChange) {
  const { date, studentId, manual } = change;
  const { results } = await loadAttendanceDay(supabase, date, change);

  const { error } = await supabase.rpc('asp_change_attendance', {
    p_student_id: studentId,
    p_date: date,
    p_status: manual?.status ?? null,
    p_dismissal_time: manual?.dismissalTime ?? null,
    p_rows: toRows(results.filter((result) => result.studentId === studentId)),
  });
  if (error) {
    throw error;
  }
}
