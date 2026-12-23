import type { Settings } from '@/asp/_lib/settings/definitions';
import { BLOCKABLE_WARNINGS } from '@/asp/_lib/settings/definitions';
import type { Db } from '@/asp/_lib/supabase/db';
import { getPlanChanges } from '@/asp/_lib/supabase/plan-changes';
import { getExports } from '@/asp/_lib/supabase/route-exports';
import { getPlanStudents } from '@/asp/_lib/supabase/route-plan-students';
import { getStopsForPlan } from '@/asp/_lib/supabase/route-stops';
import { getRoutesForPlan } from '@/asp/_lib/supabase/routes';
import { getStaffForDate } from '@/asp/_lib/supabase/staff-schedule';
import { getMissingBirthDates } from '@/asp/_lib/supabase/students';
import { getVehicles, vehiclesOn } from '@/asp/_lib/supabase/vehicles';
import { todayInTimeZone } from '@/asp/_lib/utils/dates';
import { liveChildren } from '../services/attendance/live-children';
import { loadAttendanceDay } from '../services/attendance/loadAttendanceDay';
import { buildRouteManagementView, type TripView } from './management';
import type { RoutePlanRow } from './management-types';
import { notComingSeats } from './not-coming';
import { buildRouteDocument, fingerprint } from './route-document';

type Plan = Pick<RoutePlanRow, 'id' | 'plan_date' | 'status'>;

/** Whether a trip was exported, and whether it changed since. */
function exportState(
  trip: TripView,
  settings: Settings,
  latest: { version: number; fingerprint: string } | undefined
) {
  if (!latest) {
    return null;
  }
  const current = fingerprint(buildRouteDocument(trip, settings));
  return { version: latest.version, isCurrent: current === latest.fingerprint };
}

/** Everything the route board shows for a plan, and what an export prints. */
export async function loadBoard(supabase: Db, plan: Plan, settings: Settings) {
  const date = plan.plan_date;
  const [routes, stops, students, allVehicles, staff, changes, day] = await Promise.all([
    getRoutesForPlan(supabase, plan.id),
    getStopsForPlan(supabase, plan.id),
    getPlanStudents(supabase, plan.id),
    getVehicles(supabase),
    getStaffForDate(supabase, date),
    getPlanChanges(supabase, plan.id),
    loadAttendanceDay(supabase, date, undefined, settings),
  ]);
  const vehicles = vehiclesOn(allVehicles, date);
  const today = todayInTimeZone(settings.timezone);
  const notComing = notComingSeats(
    stops.map((stop) => ({ studentId: stop.student_id, schoolId: stop.school_id })),
    liveChildren(day),
    date < today
  );
  const [missingBirthDates, exports] = await Promise.all([
    getMissingBirthDates(
      supabase,
      stops.map((stop) => stop.student_id)
    ),
    getExports(
      supabase,
      routes.map((route) => route.id)
    ),
  ]);
  const view = buildRouteManagementView({
    date,
    plan,
    routes,
    stops,
    students,
    vehicles,
    staff,
    today,
    notComing,
    tripLabels: settings.tripLabels,
    missingBirthDates,
    blockingWarnings: settings.warningsThatBlock.map((name) => BLOCKABLE_WARNINGS[name]),
  });
  const trips = view.trips.map((trip) => ({
    ...trip,
    exported: exportState(
      trip,
      settings,
      exports.find((saved) => saved.route_id === trip.id)
    ),
  }));
  return { view: { ...view, trips }, vehicles, staff, changes };
}

export type BoardTrip = Awaited<ReturnType<typeof loadBoard>>['view']['trips'][number];
