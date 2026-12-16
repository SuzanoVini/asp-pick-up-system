import type { Db } from '@/asp/_lib/supabase/db';
import { todayInTimeZone } from '@/asp/_lib/utils/dates';
import { allowedStatuses } from '../engine/compute-attendance';
import type { AttendanceResult, ManualOverride } from '../engine/types';
import { loadAttendanceDay } from '../services/attendance/loadAttendanceDay';

export function toRows(results: AttendanceResult[]) {
  return results.map((result) => ({
    student_id: result.studentId,
    status: result.status,
    dismissal_time: result.dismissalTime,
    needs_booster: result.needsBooster,
    applied_rule_ids: result.appliedRules,
    // What was saved by hand, so the database can tell this calculation is not out of date; the
    // status is always the calculated one, even where the day overrules what was set by hand.
    is_manual: result.savedOverride !== null,
    manual_status: result.savedOverride?.status ?? null,
    manual_time: result.savedOverride?.dismissalTime ?? null,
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
const NOT_ALLOWED: Partial<Record<AttendanceResult['status'], string>> = {
  N: 'On a day the child is not scheduled, choose Extra pick-up or Non-attending day.',
  E: 'On a day the child is not scheduled, choose Extra pick-up or Non-attending day.',
  A: 'This day was switched to another day, so it follows the schedule.',
  P: 'Extra pick-up is only for a day the child is not scheduled.',
};

/** A status the attendance rules do not allow on that day; its message is for the owner. */
export class AttendanceRuleError extends Error {}

export async function changeAttendance(supabase: Db, change: AttendanceChange) {
  const { date, studentId, manual } = change;
  const { results } = await loadAttendanceDay(supabase, date, change);
  const scheduled = results.find((result) => result.studentId === studentId)?.scheduledStatus;
  if (manual && scheduled && !allowedStatuses(scheduled).includes(manual.status)) {
    throw new AttendanceRuleError(NOT_ALLOWED[scheduled] ?? NOT_ALLOWED.P);
  }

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
