import type { Db } from '@/asp/_lib/supabase/db';
import { todayInTimeZone } from '@/asp/_lib/utils/dates';

/** Google Maps requests made today, per service. Google's day starts at midnight Pacific time. */
export async function getMapCallsToday(supabase: Db) {
  const { data, error } = await supabase
    .from('asp_map_calls')
    .select('service, calls')
    .eq('day', todayInTimeZone('America/Los_Angeles'));
  if (error) {
    throw error;
  }
  const calls = (service: string) => data.find((row) => row.service === service)?.calls ?? 0;
  return { routes: calls('routes'), geocoding: calls('geocoding') };
}
