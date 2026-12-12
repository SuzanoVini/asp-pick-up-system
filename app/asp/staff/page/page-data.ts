import { createClient } from '@/asp/_lib/supabase/server';
import { getStaff } from '@/asp/_lib/supabase/staff';

export async function loadStaff() {
  return getStaff(await createClient());
}
