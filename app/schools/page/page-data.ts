import { getSchools } from '@/lib/supabase/schools';
import { createClient } from '@/lib/supabase/server';

export async function loadSchools() {
  return getSchools(await createClient());
}
