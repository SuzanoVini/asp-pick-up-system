import { getGymNotices } from '@/asp/_lib/supabase/gym';
import { createClient } from '@/asp/_lib/supabase/server';

export async function loadGymNotices() {
  return getGymNotices(await createClient());
}
