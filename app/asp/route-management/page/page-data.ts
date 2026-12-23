import { loadBoard } from '@/asp/_lib/routes/load-board';
import { hasPickups, openPlan } from '@/asp/_lib/routes/open-plan';
import { isoDateSchema } from '@/asp/_lib/schemas/route-management-schemas';
import { getAuthorizedUser, requireOwner } from '@/asp/_lib/security/authorization';
import { loadSettings } from '@/asp/_lib/settings/load';
import { createClient } from '@/asp/_lib/supabase/server';
import { getStaffForDate } from '@/asp/_lib/supabase/staff-schedule';
import { getVehicles, vehiclesOn } from '@/asp/_lib/supabase/vehicles';
import { todayInTimeZone } from '@/asp/_lib/utils/dates';

export async function loadRouteManagementPageData(searchDate: string | undefined) {
  const supabase = await createClient();
  requireOwner(await getAuthorizedUser(supabase));
  const settings = await loadSettings();
  const today = todayInTimeZone(settings.timezone);
  const date = isoDateSchema.safeParse(searchDate).data ?? today;

  const plan = await openPlan(supabase, date, { syncLater: true });
  const canStart = date >= today && (await hasPickups(supabase, date));
  if (plan) {
    return { date, canStart, planId: plan.id, ...(await loadBoard(supabase, plan, settings)) };
  }
  const [vehicles, staff] = await Promise.all([
    getVehicles(supabase),
    getStaffForDate(supabase, date),
  ]);
  return {
    date,
    canStart,
    planId: null,
    view: null,
    vehicles: vehiclesOn(vehicles, date),
    staff,
    changes: [],
  };
}
