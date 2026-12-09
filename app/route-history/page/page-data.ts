import type { ManagedRouteRow, ManagedStopRow, RoutePlanRow } from '@/lib/routes/management-types';
import { isoDateSchema } from '@/lib/schemas/route-management-schemas';
import { getAuthorizedUser, requireOwner } from '@/lib/security/authorization';
import type { Db } from '@/lib/supabase/db';
import { getExports } from '@/lib/supabase/route-exports';
import { getHistoryPlans, getPlanForDate } from '@/lib/supabase/route-plans';
import { getStopsForPlan } from '@/lib/supabase/route-stops';
import { getRoutesForPlan } from '@/lib/supabase/routes';
import { createClient } from '@/lib/supabase/server';

async function loadPlanRoutes(supabase: Db, planId: string) {
  const [routes, stops]: [ManagedRouteRow[], ManagedStopRow[]] = await Promise.all([
    getRoutesForPlan(supabase, planId),
    getStopsForPlan(supabase, planId),
  ]);
  const exports = await getExports(
    supabase,
    routes.map((route) => route.id)
  );
  return {
    routes: routes.map((route) => ({
      route,
      stops: stops.filter((stop) => stop.route_id === route.id),
      exports: exports.filter((saved) => saved.route_id === route.id),
    })),
  };
}

/** Recent plans, plus the routes of the requested date or of the latest plan. */
export async function loadRouteHistory(date: string | undefined) {
  const supabase = await createClient();
  requireOwner(await getAuthorizedUser(supabase));

  const requestedDate = isoDateSchema.safeParse(date).data ?? null;
  const recentPlans: RoutePlanRow[] = await getHistoryPlans(supabase, { limit: 30 });
  const plan: RoutePlanRow | null = requestedDate
    ? await getPlanForDate(supabase, requestedDate)
    : (recentPlans[0] ?? null);

  const planRoutes = plan ? await loadPlanRoutes(supabase, plan.id) : { routes: [] };
  const selectedDate = requestedDate ?? plan?.plan_date ?? null;
  return { requestedDate, selectedDate, recentPlans, plan, ...planRoutes };
}

export type HistoryRoute = Awaited<ReturnType<typeof loadPlanRoutes>>['routes'][number];
