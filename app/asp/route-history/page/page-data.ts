import type {
  ManagedRouteRow,
  ManagedStopRow,
  RoutePlanRow,
} from '@/asp/_lib/routes/management-types';
import { isoDateSchema } from '@/asp/_lib/schemas/route-management-schemas';
import { getAuthorizedUser, requireOwner } from '@/asp/_lib/security/authorization';
import type { Db } from '@/asp/_lib/supabase/db';
import { getExports } from '@/asp/_lib/supabase/route-exports';
import { getHistoryPlans, getPlanForDate } from '@/asp/_lib/supabase/route-plans';
import { getStopsForPlan } from '@/asp/_lib/supabase/route-stops';
import { getRoutesForPlan } from '@/asp/_lib/supabase/routes';
import { createClient } from '@/asp/_lib/supabase/server';
import { getSystemSettings } from '@/asp/_lib/supabase/settings';

async function loadPlanRoutes(supabase: Db, planId: string) {
  const [routes, stops, settings]: [ManagedRouteRow[], ManagedStopRow[], { timezone: string }] =
    await Promise.all([
      getRoutesForPlan(supabase, planId),
      getStopsForPlan(supabase, planId),
      getSystemSettings(supabase),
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
      timeZone: settings.timezone,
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
