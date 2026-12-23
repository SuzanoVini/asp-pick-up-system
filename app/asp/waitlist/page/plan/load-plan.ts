import { loadYear } from '@/asp/_lib/services/school-year';
import type { Db } from '@/asp/_lib/supabase/db';
import { getEnrolledChildren } from '@/asp/_lib/supabase/enrollments';
import { getMapCallsToday } from '@/asp/_lib/supabase/map-calls';
import { getSystemSettings } from '@/asp/_lib/supabase/settings';
import { getVehicles } from '@/asp/_lib/supabase/vehicles';
import { getActiveParentContacts, getWaitlist } from '@/asp/_lib/supabase/waitlist';
import * as planDb from '@/asp/_lib/supabase/waitlist-plan';
import { todayInTimeZone } from '@/asp/_lib/utils/dates';
import { waitlistTags, withListedSchool } from '../flags';
import { coordinatesOf, type EntryRow, type ProspectRow } from './build';
import { planSchools } from './plan-schools';

/** A family asking about a place, not on the waitlist: planned as if it had just been added. */
export interface Lead {
  entry: EntryRow;
  /** Its school, when that isn't known to the app yet. */
  prospect: ProspectRow | null;
}

/** Everything the seating plan reads. */
export async function loadPlanInputs(supabase: Db) {
  const { year } = await loadYear(supabase);
  const [everyone, settings, schools, prospects, plans, vans, cache, parents, mapCalls, enrolled] =
    await Promise.all([
      getWaitlist(supabase),
      getSystemSettings(supabase),
      planDb.getSchoolsForPlan(supabase),
      planDb.getProspects(supabase),
      planDb.getRecentPlans(supabase),
      getVehicles(supabase, { isActive: true }),
      planDb.getDriveTimes(supabase),
      getActiveParentContacts(supabase),
      getMapCallsToday(supabase),
      getEnrolledChildren(supabase, year.id),
    ]);
  // A family who wants another year isn't in this year's line.
  const entries = everyone.filter((entry) => entry.school_year_id === year.id);
  // Older entries with only a typed school count for the listed school of that name.
  const listed = schools.filter((school) => school.status === 'active');
  const linked = entries.map((entry) => withListedSchool(entry, listed));
  // The seating plan's queue is the list's: with "siblings first", their families go ahead.
  const tags = waitlistTags(linked, { students: [], parents, members: [] });
  const priority = new Set(
    settings.waitlistOrder === 'siblings_first'
      ? [...tags].flatMap(([id, list]) => (list.includes('Sibling enrolled') ? [id] : []))
      : []
  );
  const gym = { lat: settings.routeOriginLat, lng: settings.routeOriginLng };
  const stored = entries;
  return {
    stored,
    entries: linked,
    settings,
    schools,
    prospects,
    plans,
    vans,
    cache,
    parents,
    mapCalls,
    enrolled,
    priority,
    gym,
  };
}

export type PlanInputs = Awaited<ReturnType<typeof loadPlanInputs>>;

/** The seating plan from what was read, with a family that is only asking counted in. */
export function planFrom(inputs: PlanInputs, lead?: Lead) {
  const { settings, gym, priority } = inputs;
  const entries = lead ? [...inputs.entries, lead.entry] : inputs.entries;
  const prospects = lead?.prospect ? [...inputs.prospects, lead.prospect] : inputs.prospects;
  return {
    plan: planSchools(
      { ...inputs, entries, prospects },
      { ...settings, today: todayInTimeZone(settings.timezone), gym, priority }
    ),
    coordinates: coordinatesOf(gym, inputs.schools, prospects),
  };
}
