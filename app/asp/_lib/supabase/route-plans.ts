import type { Db } from '@/asp/_lib/supabase/db';
import type { Json } from './types';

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

/** Dates from this one onward that have a plan still being edited. */
export async function getDraftPlanDates(supabase: Db, from: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('asp_route_plans')
    .select('plan_date')
    .eq('status', 'draft')
    .gte('plan_date', from);
  if (error) {
    throw error;
  }
  return data.map((plan) => plan.plan_date);
}

/** Starts a day's plan. Does nothing if it already exists. */
export async function createPlan(
  supabase: Db,
  date: string,
  attendance: Json,
  copyLastWeek: boolean
): Promise<string> {
  const { data, error } = await supabase.rpc('asp_create_plan', {
    p_date: date,
    p_rows: attendance,
    p_copy_last_week: copyLastWeek,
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
