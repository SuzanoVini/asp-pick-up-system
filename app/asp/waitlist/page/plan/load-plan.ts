import type { Db } from '@/asp/_lib/supabase/db';
import { getSystemSettings } from '@/asp/_lib/supabase/settings';
import { getVehicles } from '@/asp/_lib/supabase/vehicles';
import { getActiveParentContacts, getWaitlist } from '@/asp/_lib/supabase/waitlist';
import * as planDb from '@/asp/_lib/supabase/waitlist-plan';
import { todayInTimeZone } from '@/asp/_lib/utils/dates';
import { waitlistTags, withListedSchool } from '../flags';
import { coordinatesOf } from './build';
import { planSchools } from './plan-schools';

/** Everything the seating plan reads, and the plan itself. */
export async function loadSchoolsPlan(supabase: Db) {
  const [entries, settings, schools, prospects, plans, vans, cache, parents] = await Promise.all([
    getWaitlist(supabase),
    getSystemSettings(supabase),
    planDb.getSchoolsForPlan(supabase),
    planDb.getProspects(supabase),
    planDb.getRecentPlans(supabase),
    getVehicles(supabase, { isActive: true }),
    planDb.getDriveTimes(supabase),
    getActiveParentContacts(supabase),
  ]);
  // The same queue as the family list: with "siblings first", their families go ahead.
  const tags = waitlistTags(entries, { students: [], parents, members: [] });
  const priority = new Set(
    settings.waitlistOrder === 'siblings_first'
      ? [...tags].flatMap(([id, list]) => (list.includes('Sibling enrolled') ? [id] : []))
      : []
  );
  const gym = { lat: settings.routeOriginLat, lng: settings.routeOriginLng };
  // Older entries with only a typed school count for the listed school of that name, as in the list.
  const listed = schools.filter((school) => school.status === 'active');
  const linked = entries.map((entry) => withListedSchool(entry, listed));
  const plan = planSchools(
    { entries: linked, schools, prospects, plans, vans, cache },
    { ...settings, today: todayInTimeZone(settings.timezone), gym, priority }
  );
  const unplaced = prospects.filter((p) => p.lat === null || p.lng === null).length;
  return {
    plan: { ...plan, unplaced },
    coordinates: coordinatesOf(gym, schools, prospects),
    prospects,
    schools,
  };
}
