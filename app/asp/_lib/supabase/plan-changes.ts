import type { Db } from '@/asp/_lib/supabase/db';

export async function getPlanChanges(supabase: Db, planId: string) {
  const { data, error } = await supabase
    .from('asp_plan_changes')
    .select('*')
    .eq('plan_id', planId)
    .order('subject_name');
  if (error) {
    throw error;
  }
  return data;
}

export async function deletePlanChanges(supabase: Db, ids: string[]) {
  const { error } = await supabase.from('asp_plan_changes').delete().in('id', ids);
  if (error) {
    throw error;
  }
}
