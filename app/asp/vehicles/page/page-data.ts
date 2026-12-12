import { createClient } from '@/asp/_lib/supabase/server';
import { getVehicles } from '@/asp/_lib/supabase/vehicles';

export async function loadVehicles() {
  return getVehicles(await createClient());
}
