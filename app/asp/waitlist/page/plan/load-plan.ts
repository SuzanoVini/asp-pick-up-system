import { loadYear } from '@/asp/_lib/services/school-year';
import type { Db } from '@/asp/_lib/supabase/db';
import { getEnrolledChildren } from '@/asp/_lib/supabase/enrollments';
import { getMapCallsToday } from '@/asp/_lib/supabase/map-calls';
import { getYearSchools } from '@/asp/_lib/supabase/school-years';
import type { Row } from '@/asp/_lib/supabase/types';
import { getVehicles, vehiclesOn } from '@/asp/_lib/supabase/vehicles';
import { getActiveParentContacts, getSeatsStamp, getWaitlist } from '@/asp/_lib/supabase/waitlist';
import * as planDb from '@/asp/_lib/supabase/waitlist-plan';
import { addDays, startOfWeek } from '@/asp/_lib/utils/dates';
import { waitlistTags, withListedSchool } from '../flags';
import {
  coordinatesOf,
  type EnrolledRow,
  type EntryRow,
  type ProspectRow,
  type SchoolRow,
} from './build';
import { planSchools } from './plan-schools';
import { ridersOf } from './riders';

/** A family asking about a place, not on the waitlist: planned as if it had just been added. */
export interface Lead {
  entry: EntryRow;
  /** Its school, when that isn't known to the app yet. */
  prospect: ProspectRow | null;
}

/** Each school with the times and the decision it has in one year. */
function schoolsOfYear<S extends SchoolRow>(
  schools: S[],
  rows: Row<'asp_school_year_schools'>[],
  yearId: string
) {
  const own = new Map(
    rows.filter((row) => row.school_year_id === yearId).map((row) => [row.school_id, row])
  );
  return schools.map((school) => {
    const theirs = own.get(school.id);
    return theirs
      ? {
          ...school,
          standard_dismissal_time: theirs.standard_dismissal_time,
          weekday_dismissal_times: theirs.weekday_dismissal_times,
          service: theirs.service,
          confirmed: theirs.confirmed_on !== null,
        }
      : { ...school, service: 'automatic' as const, confirmed: false };
  });
}

/**
 * An entry for a child who has a seat in this year already is a request of theirs: only what goes
 * beyond that seat still needs one. When nothing does, the entry stands for the seat on the days it
 * asks for, so that each day is counted once.
 */
export function asRequests<E extends EntryRow, R extends EnrolledRow>(entries: E[], riders: R[]) {
  const held = new Map(riders.map((row) => [row.student_id, row]));
  const same = new Map<string, string[]>();
  const asked = entries.map((entry) => {
    const open = ['waiting', 'offered'].includes(entry.status) && !entry.wanted_days;
    const own = open && entry.student_id ? held.get(entry.student_id) : undefined;
    const wanted = entry.intended_days;
    if (!own || !wanted?.length) {
      return entry;
    }
    const beyond = wanted.filter(
      (day) => entry.school_id !== own.school_id || !own.contract_days.includes(day)
    );
    if (beyond.length === 0) {
      same.set(own.student_id, wanted);
    }
    return { ...entry, wanted_days: wanted, intended_days: beyond.length ? beyond : wanted };
  });
  return {
    entries: asked,
    enrolled: riders.map((row) => ({
      ...row,
      contract_days: row.contract_days.filter((day) => !same.get(row.student_id)?.includes(day)),
    })),
  };
}

/** The year whose list is asked for; one that is over can't be planned, so the current one. */
async function openYear(supabase: Db, asked?: string) {
  const choice = await loadYear(supabase, asked);
  const { years, today, current } = choice;
  const year = choice.isPast ? current : choice.year;
  return {
    ...choice,
    year,
    isPast: false,
    years: years.filter((item) => item.ends_on >= today),
    before: years.filter((item) => item.ends_on < year.starts_on).at(-1),
    /** Nobody is picked up in it yet: planned from the routes of the year before. */
    future: year.starts_on > today,
  };
}

/** The sheets a year is planned from: a coming year's own, over the week chosen to start from. */
async function plansFor(supabase: Db, year: Row<'asp_school_years'>, future: boolean) {
  if (!(future && year.base_week)) {
    return planDb.getRecentPlans(supabase);
  }
  const from = startOfWeek(year.base_week);
  const [newest, base] = await Promise.all([
    planDb.getRecentPlans(supabase),
    planDb.getRecentPlans(supabase, { from, to: addDays(from, 6) }),
  ]);
  return [...newest.filter((plan) => plan.plan_date >= year.starts_on), ...base];
}

/** Everything the seating plan of a school year reads. */
export async function loadPlanInputs(supabase: Db, asked?: string) {
  const choice = await openYear(supabase, asked);
  const { year, before, future, settings: general } = choice;
  // First: an offer is refused when anything changed after this.
  const stamp = await getSeatsStamp(supabase, year.id);
  const [everyone, schools, yearSchools, prospects, plans, vans, cache, parents, mapCalls, rows] =
    await Promise.all([
      getWaitlist(supabase),
      planDb.getSchoolsForPlan(supabase),
      getYearSchools(supabase),
      planDb.getProspects(supabase),
      plansFor(supabase, year, future),
      getVehicles(supabase, { isActive: true }),
      planDb.getDriveTimes(supabase),
      getActiveParentContacts(supabase),
      getMapCallsToday(supabase),
      getEnrolledChildren(supabase, before ? [year.id, before.id] : [year.id]),
    ]);
  const settings = year.class_start ? { ...general, classStart: year.class_start } : general;
  const stored = everyone.filter((entry) => entry.school_year_id === year.id);
  // Older entries with only a typed school count for the listed school of that name.
  const listed = schools.filter((school) => school.status === 'active');
  const day = future ? year.starts_on : choice.today;
  const riders = ridersOf(rows, year, before).filter((row) => row.end_date >= day);
  const { entries, enrolled } = asRequests(
    stored.map((entry) => withListedSchool(entry, listed)),
    riders
  );
  // The seating plan's queue is the list's: with "siblings first", their families go ahead.
  const tags = waitlistTags(entries, { students: [], parents, members: [] });
  const siblingsFirst = settings.waitlistOrder === 'siblings_first';
  // A child who was here before goes ahead of a new one, between equals.
  const priority = new Set(
    entries
      .filter(
        ({ id, student_id: child }) =>
          child || (siblingsFirst && tags.get(id)?.includes('Sibling enrolled'))
      )
      .map(({ id }) => id)
  );
  return {
    choice,
    year,
    future,
    stamp,
    stored,
    entries,
    settings,
    schools: schoolsOfYear(schools, yearSchools, year.id),
    prospects,
    plans,
    vans: vehiclesOn(vans, day).filter((van) => van.is_active),
    cache,
    parents,
    mapCalls,
    enrolled,
    /** Children with an enrollment of their own in this year: their entries are requests. */
    holders: new Set(
      riders.filter((row) => row.school_year_id === year.id).map((row) => row.student_id)
    ),
    priority,
    gym: { lat: settings.routeOriginLat, lng: settings.routeOriginLng },
  };
}

export type PlanInputs = Awaited<ReturnType<typeof loadPlanInputs>>;

/** The seating plan from what was read, with a family that is only asking counted in. */
export function planFrom(inputs: PlanInputs, lead?: Lead) {
  const { settings, gym, priority, year, future, choice } = inputs;
  const entries = lead ? [...inputs.entries, lead.entry] : inputs.entries;
  const prospects = lead?.prospect ? [...inputs.prospects, lead.prospect] : inputs.prospects;
  // A coming year is planned as on its first day, from the newest sheets there are.
  const day = future
    ? { today: year.starts_on, sheetsUntil: year.ends_on }
    : { today: choice.today };
  return {
    plan: planSchools({ ...inputs, entries, prospects }, { ...settings, ...day, gym, priority }),
    coordinates: coordinatesOf(gym, inputs.schools, prospects),
  };
}
