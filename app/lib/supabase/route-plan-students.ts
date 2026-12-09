import type { Db } from '@/lib/supabase/db';

export async function getPlanStudents(supabase: Db, planId: string) {
  const { data, error } = await supabase
    .from('asp_route_plan_students')
    .select('*')
    .eq('plan_id', planId)
    .order('student_name_snapshot');
  if (error) {
    throw error;
  }
  return data;
}
