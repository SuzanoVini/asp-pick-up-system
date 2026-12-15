import type { Db } from '@/asp/_lib/supabase/db';

/** What was set by hand on any of these dates. */
export async function getManualOverridesOn(supabase: Db, dates: string[]) {
  const { data, error } = await supabase
    .from('asp_daily_attendance')
    .select('*')
    .in('date', dates)
    .eq('is_manual_override', true);
  if (error) {
    throw error;
  }
  return data;
}

export async function getManualOverrides(supabase: Db, date: string) {
  const { data, error } = await supabase
    .from('asp_daily_attendance')
    .select('*')
    .eq('date', date)
    .eq('is_manual_override', true);
  if (error) {
    throw error;
  }
  return data;
}
