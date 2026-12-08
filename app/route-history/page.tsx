import { PlanSummary } from './page/PlanSummary';
import { loadRouteHistory } from './page/page-data';
import { RecentPlans } from './page/RecentPlans';
import { RouteCard } from './page/RouteCard';

interface PageProps {
  searchParams: Promise<{ date?: string }>;
}

export default async function RouteHistoryPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const { requestedDate, selectedDate, recentPlans, plan, routes, stopsByRoute } =
    await loadRouteHistory(params.date);
  const exportedCount = routes.filter((route) => route.exported_at).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Route History</h1>
          <p className="text-sm text-gray-500">
            Persisted route plans and when each lane was exported.
          </p>
        </div>
        <form className="flex items-center gap-2">
          <input
            type="date"
            name="date"
            defaultValue={selectedDate ?? undefined}
            className="rounded-md border border-gray-300 px-3 py-1.5 text-sm"
          />
          <button
            type="submit"
            className="rounded-md bg-[var(--color-primary)] px-3 py-1.5 text-sm font-medium text-white hover:opacity-90"
          >
            View
          </button>
        </form>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
        <div className="space-y-4 lg:col-span-3">
          {plan ? (
            <>
              <PlanSummary plan={plan} laneCount={routes.length} exportedCount={exportedCount} />
              {routes.map((route) => (
                <RouteCard key={route.id} route={route} stops={stopsByRoute.get(route.id) ?? []} />
              ))}
              {routes.length === 0 && (
                <div className="rounded-lg border border-dashed border-gray-300 bg-gray-50 p-8 text-center text-sm text-gray-500">
                  This plan has no route lanes.
                </div>
              )}
            </>
          ) : (
            <div className="rounded-lg border border-dashed border-gray-300 bg-gray-50 p-8 text-center text-sm text-gray-500">
              {requestedDate
                ? `No route plan exists for ${requestedDate}.`
                : 'No route plans yet. Build one in Route Management to see it here.'}
            </div>
          )}
        </div>

        <div>
          <RecentPlans plans={recentPlans} selectedDate={selectedDate} />
        </div>
      </div>
    </div>
  );
}
