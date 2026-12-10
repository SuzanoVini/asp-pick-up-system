import { loadBoard } from '@/lib/routes/load-board';
import { openPlan } from '@/lib/routes/open-plan';
import { isoDateSchema } from '@/lib/schemas/route-management-schemas';
import { getAuthorizedUser, requireOwner } from '@/lib/security/authorization';
import { loadSettings } from '@/lib/settings/load';
import { createClient } from '@/lib/supabase/server';
import { getStaffForDate } from '@/lib/supabase/staff-schedule';
import { getVehicles } from '@/lib/supabase/vehicles';
import { todayInTimeZone, weekdayOf } from '@/lib/utils/dates';

export async function loadRouteManagementPageData(searchDate: string | undefined) {
  const supabase = await createClient();
  requireOwner(await getAuthorizedUser(supabase));
  const settings = await loadSettings();
  const today = todayInTimeZone(settings.timezone);
  const date = isoDateSchema.safeParse(searchDate).data ?? today;

  const plan = await openPlan(supabase, date, { syncLater: true });
  const canStart = date >= today && weekdayOf(date) !== null;
  if (plan) {
    return { date, canStart, planId: plan.id, ...(await loadBoard(supabase, plan, settings)) };
  }
  const [vehicles, staff] = await Promise.all([
    getVehicles(supabase),
    getStaffForDate(supabase, date),
  ]);
  return { date, canStart, planId: null, view: null, vehicles, staff, changes: [] };
}
