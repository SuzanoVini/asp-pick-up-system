import type { SupabaseClient } from '@supabase/supabase-js';
import type { AttendanceResult } from '../engine/types';
import { loadAttendanceDay } from '../services/attendance/loadAttendanceDay';

export async function materializeAttendanceForDate(
  supabase: SupabaseClient,
  date: string
): Promise<AttendanceResult[]> {
  const { results } = await loadAttendanceDay(supabase, date);

  const now = new Date().toISOString();
  const rows = results.map((result) => ({
    student_id: result.studentId,
    date,
    status: result.status,
    original_status: result.status,
    effective_dismissal_time: result.effectiveDismissalTime,
    is_manual_override: result.isManualOverride,
    applied_rule_ids: result.appliedRules,
    modified_by: result.isManualOverride ? 'manual' : 'system',
    materialized_at: now,
  }));
  const { error } = await supabase.rpc('persist_materialized_attendance_and_sync_plan', {
    p_date: date,
    p_rows: rows,
  });
  if (error) {
    throw error;
  }

  return results;
}
