import { createClient } from '@/lib/supabase/server';
import { getWaitlist } from '@/lib/supabase/waitlist';

export async function loadWaitlist() {
  return getWaitlist(await createClient());
}
