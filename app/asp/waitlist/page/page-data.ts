import { createClient } from '@/asp/_lib/supabase/server';
import { getWaitlist } from '@/asp/_lib/supabase/waitlist';

export async function loadWaitlist() {
  return getWaitlist(await createClient());
}
