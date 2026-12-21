import type { Db } from '@/asp/_lib/supabase/db';
import type { Insert } from './types';

/**
 * Schools not served yet that some family is waiting for (one nobody points at any more isn't
 * offered again).
 */
export async function getProspects(supabase: Db) {
  const { data, error } = await supabase
    .from('asp_school_prospects')
    .select('id, name, address, lat, lng, dismissal_time, asp_waitlist!inner(id)')
    .is('school_id', null)
    .order('name');
  if (error) {
    throw error;
  }
  return data.map(({ asp_waitlist: _entries, ...prospect }) => prospect);
}

/** Saves where a school not served yet is, once its address has been found on the map. */
export async function locateProspect(supabase: Db, id: string, at: { lat: number; lng: number }) {
  const { error } = await supabase.from('asp_school_prospects').update(at).eq('id', id);
  if (error) {
    throw error;
  }
}

/** Removes one just added for an edit that turned out not to apply. */
export async function deleteProspect(supabase: Db, id: string) {
  const { error } = await supabase.from('asp_school_prospects').delete().eq('id', id);
  if (error) {
    throw error;
  }
}

export async function createProspect(supabase: Db, input: Insert<'asp_school_prospects'>) {
  const { data, error } = await supabase
    .from('asp_school_prospects')
    .insert(input)
    .select('id')
    .single();
  if (error) {
    throw error;
  }
  return data.id;
}

/** Every school with what the route check needs: where it is and when it lets out. */
export async function getSchoolsForPlan(supabase: Db) {
  const { data, error } = await supabase
    .from('asp_schools')
    .select('id, name, status, lat, lng, standard_dismissal_time, weekday_dismissal_times');
  if (error) {
    throw error;
  }
  return data;
}

/** Recent plans with their trips and seated children, newest first: enough to find each weekday's. */
export async function getRecentPlans(supabase: Db) {
  const { data, error } = await supabase
    .from('asp_route_plans')
    .select(
      'plan_date, asp_routes(id, vehicle_id, run_number, asp_route_stops(school_id, order_index, dismissal_time_snapshot, needs_booster))'
    )
    .order('plan_date', { ascending: false })
    .limit(40);
  if (error) {
    throw error;
  }
  return data;
}

const PAGE = 1000;

/** Every saved drive time, page by page: the API returns at most 1,000 rows a request. */
export async function getDriveTimes(supabase: Db) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('asp_distance_cache')
      .select('origin_lat_lng, destination_lat_lng, duration_min')
      .eq('provider', 'google_maps')
      .eq('travel_mode', 'driving')
      .order('id')
      .range(from, from + PAGE - 1);
    if (error) {
      throw error;
    }
    rows.push(...data);
    if (data.length < PAGE) {
      return rows;
    }
  }
}

export async function saveDriveTime(
  supabase: Db,
  leg: { origin: string; destination: string; km: number; minutes: number }
) {
  const { error } = await supabase.from('asp_distance_cache').upsert(
    {
      provider: 'google_maps',
      travel_mode: 'driving',
      origin_lat_lng: leg.origin,
      destination_lat_lng: leg.destination,
      distance_km: leg.km,
      duration_min: leg.minutes,
    },
    { onConflict: 'provider,origin_lat_lng,destination_lat_lng,travel_mode' }
  );
  if (error) {
    throw error;
  }
}
