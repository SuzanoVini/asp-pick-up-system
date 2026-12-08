import { createClient } from '@/lib/supabase/server';
import { getStaff } from '@/lib/supabase/staff';

export async function loadStaff() {
  return getStaff(await createClient());
}
