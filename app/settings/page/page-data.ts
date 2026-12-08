import { createClient } from '@/lib/supabase/server';
import { getSystemSettings } from '@/lib/supabase/settings';

export async function loadSettings() {
  return getSystemSettings(await createClient());
}
