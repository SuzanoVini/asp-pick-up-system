import { sameName } from '@/asp/_lib/import/parse';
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

/** Saves where a school not served yet is (and, when retyped, its corrected address). */
export async function locateProspect(
  supabase: Db,
  id: string,
  at: { lat: number | null; lng: number | null; address?: string }
) {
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

/**
 * A school already known by this name, ignoring case and spaces: one in the list (served ones
 * first), else one not served yet. Null when the name is new.
 * ponytail: reads both lists whole (a program has tens of schools, far under the 1,000-row API cap)
 * and isn't atomic with the create that may follow: two owners typing the same new school in the
 * same second could still make two; enrolling then refuses the second school by name.
 */
export async function findSchoolNamed(supabase: Db, name: string) {
  const [schools, prospects] = await Promise.all([
    supabase.from('asp_schools').select('id, name, status'),
    supabase
      .from('asp_school_prospects')
      .select('id, name, lat, lng')
      .is('school_id', null)
      .order('created_at'),
  ]);
  if (schools.error) {
    throw schools.error;
  }
  if (prospects.error) {
    throw prospects.error;
  }
  const key = sameName(name);
  const school = [...schools.data]
    .sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active'))
    .find((row) => sameName(row.name) === key);
  if (school) {
    return { school_id: school.id, prospect_id: null };
  }
  const prospect = prospects.data.find((row) => sameName(row.name) === key);
  return prospect
    ? {
        school_id: null,
        prospect_id: prospect.id,
        unplaced: prospect.lat === null || prospect.lng === null,
      }
    : null;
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
    .select(
      'id, name, address, status, lat, lng, standard_dismissal_time, weekday_dismissal_times'
    );
  if (error) {
    throw error;
  }
  return data;
}

/**
 * Plans with their trips and seated children, newest first: the latest ones, enough to find each
 * weekday's, or only those of one week.
 */
export async function getRecentPlans(supabase: Db, week?: { from: string; to: string }) {
  let query = supabase
    .from('asp_route_plans')
    .select(
      'plan_date, asp_routes(id, vehicle_id, run_number, asp_route_stops(student_id, school_id, order_index, dismissal_time_snapshot))'
    )
    .order('plan_date', { ascending: false })
    .limit(40);
  if (week) {
    query = query.gte('plan_date', week.from).lte('plan_date', week.to);
  }
  const { data, error } = await query;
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
