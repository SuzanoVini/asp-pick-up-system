import { buildRouteManagementView } from '@/lib/routes/management';
import { openPlan } from '@/lib/routes/open-plan';
import { isoDateSchema } from '@/lib/schemas/route-management-schemas';
import { getAuthorizedUser, requireOwner } from '@/lib/security/authorization';
import { loadSettings } from '@/lib/settings/load';
import { getPlanChanges } from '@/lib/supabase/plan-changes';
import { getPlanStudents } from '@/lib/supabase/route-plan-students';
import { getStopsForPlan } from '@/lib/supabase/route-stops';
import { getRoutesForPlan } from '@/lib/supabase/routes';
import { createClient } from '@/lib/supabase/server';
import { getStaffForDate } from '@/lib/supabase/staff-schedule';
import { getVehicles } from '@/lib/supabase/vehicles';
import { todayInTimeZone, weekdayOf } from '@/lib/utils/dates';

export async function loadRouteManagementPageData(searchDate: string | undefined) {
  const supabase = await createClient();
  requireOwner(await getAuthorizedUser(supabase));
  const { timezone, tripLabels } = await loadSettings();
  const today = todayInTimeZone(timezone);
  const date = isoDateSchema.safeParse(searchDate).data ?? today;

  const plan = await openPlan(supabase, date);
  const planId = plan?.id;
  const [vehicles, staff, routes, stops, students, changes] = await Promise.all([
    getVehicles(supabase),
    getStaffForDate(supabase, date),
    planId ? getRoutesForPlan(supabase, planId) : [],
    planId ? getStopsForPlan(supabase, planId) : [],
    planId ? getPlanStudents(supabase, planId) : [],
    planId ? getPlanChanges(supabase, planId) : [],
  ]);

  const input = { date, plan, routes, stops, students, vehicles, staff, tripLabels };
  return {
    date,
    planId,
    canStart: date >= today && weekdayOf(date) !== null,
    view: buildRouteManagementView(input),
    vehicles: vehicles.filter((vehicle) => vehicle.is_active),
    staff,
    changes,
  };
}
