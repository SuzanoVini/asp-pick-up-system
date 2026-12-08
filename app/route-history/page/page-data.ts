import type { ManagedRouteRow, ManagedStopRow, RoutePlanRow } from '@/lib/routes/management-types';
import { isoDateSchema } from '@/lib/schemas/route-management-schemas';
import { getAuthorizedUser, requireOwner } from '@/lib/security/authorization';
import { getHistoryPlans, getPlanForDate } from '@/lib/supabase/route-plans';
import { getStopsForPlan } from '@/lib/supabase/route-stops';
import { getRoutesForPlan } from '@/lib/supabase/routes';
import { createClient } from '@/lib/supabase/server';

async function loadPlanRoutes(planId: string) {
  const supabase = await createClient();
  const [routes, stops]: [ManagedRouteRow[], ManagedStopRow[]] = await Promise.all([
    getRoutesForPlan(supabase, planId),
    getStopsForPlan(supabase, planId),
  ]);
  const stopsByRoute = new Map<string, ManagedStopRow[]>();
  for (const stop of stops) {
    const routeStops = stopsByRoute.get(stop.route_id) ?? [];
    routeStops.push(stop);
    stopsByRoute.set(stop.route_id, routeStops);
  }
  return { routes, stopsByRoute };
}

/** Recent plans, plus the routes of the requested date or of the latest plan. */
export async function loadRouteHistory(date: string | undefined) {
  const supabase = await createClient();
  requireOwner(await getAuthorizedUser(supabase));

  const parsed = isoDateSchema.safeParse(date);
  const requestedDate = parsed.success ? parsed.data : null;
  const recentPlans: RoutePlanRow[] = await getHistoryPlans(supabase, { limit: 30 });
  const plan: RoutePlanRow | null = requestedDate
    ? await getPlanForDate(supabase, requestedDate)
    : (recentPlans[0] ?? null);

  const planRoutes = plan
    ? await loadPlanRoutes(plan.id)
    : { routes: [], stopsByRoute: new Map<string, ManagedStopRow[]>() };
  const selectedDate = requestedDate ?? plan?.plan_date ?? null;
  return { requestedDate, selectedDate, recentPlans, plan, ...planRoutes };
}
