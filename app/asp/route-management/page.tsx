import { NoAnswerYet } from '@/asp/_components/dashboard/NoAnswerYet';
import { PageTitle } from '@/asp/_components/settings/PageTitle';
import { loadUnanswered } from '@/asp/_lib/services/season';
import { PlanChanges } from './page/PlanChanges';
import { loadRouteManagementPageData } from './page/page-data';
import { ReadinessPanel } from './page/ReadinessPanel';
import { RouteManagementBoard } from './page/RouteManagementBoard';
import { StartPlanButton } from './page/StartPlanButton';
import { VehicleDefaults } from './page/VehicleDefaults';

interface PageProps {
  searchParams: Promise<{ date?: string }>;
}

export default async function RouteManagementPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const { date, planId, canStart, view, vehicles, staff, changes } =
    await loadRouteManagementPageData(params.date);
  const unanswered = await loadUnanswered(date);
  const active = vehicles.filter((vehicle) => vehicle.is_active);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle title="Route Management" scope={['routes', 'export']}>
          <VehicleDefaults vehicles={active} staff={staff} />
        </PageTitle>
        <form className="flex items-center gap-2">
          <input
            type="date"
            name="date"
            aria-label="Date"
            defaultValue={date}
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

      <NoAnswerYet date={date} kids={unanswered} />

      {planId && view ? (
        <>
          <PlanChanges
            changes={changes}
            toSeat={view.unroutedStudents.map((student) => student.name)}
            routableCount={view.routableCount}
          />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
            <div className="lg:col-span-3">
              <RouteManagementBoard
                planId={planId}
                trips={view.trips}
                unroutedStudents={view.unroutedStudents}
                vehicles={active}
                staff={staff}
              />
            </div>
            <ReadinessPanel result={view.readiness} />
          </div>
        </>
      ) : (
        <div className="rounded-lg border border-dashed border-gray-300 bg-gray-50 p-8 text-center text-sm text-gray-500">
          <p className="mb-3">There is no route for this day.</p>
          {canStart && <StartPlanButton date={date} />}
        </div>
      )}
    </div>
  );
}
