import type { Db } from '@/lib/supabase/db';
import type { RoutePlanStudentRow } from '../routes/management-types';

export type RoutePlanStudentSnapshotInput = Pick<
  RoutePlanStudentRow,
  | 'student_id'
  | 'school_id'
  | 'attendance_status'
  | 'drop_off_only'
  | 'needs_booster'
  | 'student_name_snapshot'
  | 'school_name_snapshot'
>;

export async function getPlanForDate(supabase: Db, date: string) {
  const { data, error } = await supabase
    .from('asp_route_plans')
    .select('*')
    .eq('plan_date', date)
    .maybeSingle();
  if (error) {
    throw error;
  }
  return data;
}

export async function getPlanById(supabase: Db, id: string) {
  const { data, error } = await supabase.from('asp_route_plans').select('*').eq('id', id).single();
  if (error) {
    throw error;
  }
  return data;
}

export async function replacePlanSnapshot(
  supabase: Db,
  date: string,
  students: readonly RoutePlanStudentSnapshotInput[]
) {
  const { data, error } = await supabase.rpc('replace_route_plan_snapshot', {
    p_plan_date: date,
    p_students: [...students],
  });
  if (error) {
    throw error;
  }
  return data;
}

export async function finalizePlan(
  supabase: Db,
  planId: string,
  decision: {
    acknowledgedWarnings: string[];
    overriddenBlockers: string[];
    overrideReason: string | null;
  }
) {
  const { data, error } = await supabase.rpc('finalize_route_plan', {
    p_plan_id: planId,
    p_acknowledged_warnings: decision.acknowledgedWarnings,
    p_overridden_blockers: decision.overriddenBlockers,
    p_override_reason: decision.overrideReason,
  });
  if (error) {
    throw error;
  }
  return data;
}

export async function reopenPlan(supabase: Db, planId: string, reason: string) {
  const { data, error } = await supabase.rpc('reopen_route_plan', {
    p_plan_id: planId,
    p_reason: reason,
  });
  if (error) {
    throw error;
  }
  return data;
}

export async function getHistoryPlans(supabase: Db, options: { date?: string; limit: number }) {
  // Plans are no longer "finalized" — exporting a lane's PDF is the commit
  // point and does not lock anything, so history lists every persisted plan
  // and each lane reports its own export state.
  let query = supabase
    .from('asp_route_plans')
    .select('*')
    .order('plan_date', { ascending: false })
    .limit(options.limit);
  if (options.date) {
    query = query.eq('plan_date', options.date);
  }
  const { data, error } = await query;
  if (error) {
    throw error;
  }
  return data;
}

/** Brings a day's draft plan in line with its saved attendance. */
export async function syncPlan(supabase: Db, date: string) {
  const { error } = await supabase.rpc('asp_sync_plan', { p_date: date });
  if (error) {
    throw error;
  }
}
