import { format } from 'date-fns';
import type { RoutePlanRow } from '@/asp/_lib/routes/management-types';

interface PlanSummaryProps {
  plan: RoutePlanRow;
  laneCount: number;
  exportedCount: number;
}

export function PlanSummary({ plan, laneCount, exportedCount }: PlanSummaryProps) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-semibold text-gray-950">
            {format(new Date(`${plan.plan_date}T00:00:00`), 'EEEE, MMMM d, yyyy')}
          </p>
          <p className="mt-1 text-xs text-gray-500">
            {`${exportedCount} of ${laneCount} lane(s) exported`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="rounded bg-gray-100 px-2 py-1 font-medium text-gray-600">
            {plan.routable_count} routable
          </span>
          <span className="rounded bg-gray-100 px-2 py-1 font-medium text-gray-600">
            {plan.drop_off_count} drop-off
          </span>
          <span className="rounded bg-gray-100 px-2 py-1 font-medium text-gray-600">
            {plan.absent_count} absent
          </span>
          <span className="rounded bg-gray-100 px-2 py-1 font-medium text-gray-600">
            {plan.school_count} school(s)
          </span>
        </div>
      </div>
    </div>
  );
}
