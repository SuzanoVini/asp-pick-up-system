import { createClient } from '@/lib/supabase/server';
import { getVehicles } from '@/lib/supabase/vehicles';

export async function loadVehicles() {
  return getVehicles(await createClient());
}
