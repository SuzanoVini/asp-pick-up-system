import { getSchools } from '@/asp/_lib/supabase/schools';
import { createClient } from '@/asp/_lib/supabase/server';

export async function loadSchools() {
  return getSchools(await createClient());
}
