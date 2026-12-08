import { buildRouteManagementView } from '@/lib/routes/management';
import { isoDateSchema } from '@/lib/schemas/route-management-schemas';
import { getAuthorizedUser, requireOwner } from '@/lib/security/authorization';
import type { Db } from '@/lib/supabase/db';
import { getPlanStudents } from '@/lib/supabase/route-plan-students';
import { getPlanForDate } from '@/lib/supabase/route-plans';
import { getStopsForPlan } from '@/lib/supabase/route-stops';
import { getRoutesForPlan } from '@/lib/supabase/routes';
import { createClient } from '@/lib/supabase/server';
import { getSystemSettings } from '@/lib/supabase/settings';
import { getAvailableStaffAndAssignmentsForDate } from '@/lib/supabase/staff-schedule';
import { getActiveVehicles } from '@/lib/supabase/vehicles';
import { todayInTimeZone } from '@/lib/utils/dates';

export function resolveRouteManagementDate(date: string | undefined, today: string) {
  const parsed = isoDateSchema.safeParse(date);
  return parsed.success ? parsed.data : today;
}

const EMPTY_EDITOR = {
  routes: [],
  stops: [],
  students: [],
  vehicles: [],
  staff: [],
  assignments: [],
};

async function loadEditor(supabase: Db, planId: string, date: string) {
  const [routes, stops, students, vehicles, schedule] = await Promise.all([
    getRoutesForPlan(supabase, planId),
    getStopsForPlan(supabase, planId),
    getPlanStudents(supabase, planId),
    getActiveVehicles(supabase),
    getAvailableStaffAndAssignmentsForDate(supabase, date),
  ]);
  return { routes, stops, students, vehicles, ...schedule };
}

export async function loadRouteManagementPageData(searchDate: string | undefined) {
  const supabase = await createClient();
  const user = await getAuthorizedUser(supabase);
  requireOwner(user);
  const settings = await getSystemSettings(supabase);
  const date = resolveRouteManagementDate(searchDate, todayInTimeZone(settings.timezone));

  const plan = await getPlanForDate(supabase, date);
  const editor = plan ? await loadEditor(supabase, plan.id, date) : EMPTY_EDITOR;

  return { date, plan, view: buildRouteManagementView({ date, plan, ...editor }), editor };
}
