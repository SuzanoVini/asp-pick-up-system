import type { Db } from '@/asp/_lib/supabase/db';

export async function getUserRole(supabase: Db, userId: string) {
  const { data, error } = await supabase
    .from('user_profiles')
    .select('role')
    .eq('id', userId)
    .maybeSingle();
  if (error) {
    throw error;
  }
  return data?.role ?? null;
}
