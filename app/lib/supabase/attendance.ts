import type { Db } from '@/lib/supabase/db';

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
