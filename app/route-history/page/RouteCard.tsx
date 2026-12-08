import { format } from 'date-fns';
import { MapPin } from 'lucide-react';
import type { ManagedRouteRow, ManagedStopRow } from '@/lib/routes/management-types';
import { RouteExportButton } from '@/route-management/page/RouteExportButton';

function formatTimestamp(value: string | null): string | null {
  return value ? format(new Date(value), 'MMM d, yyyy h:mm a') : null;
}

export function RouteCard({ route, stops }: { route: ManagedRouteRow; stops: ManagedStopRow[] }) {
  const exportedAt = formatTimestamp(route.exported_at);
  return (
    <div className="rounded-lg border border-gray-200">
      <div className="border-b border-gray-100 bg-gray-50 px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold text-gray-950">
              {route.vehicle_name_snapshot ?? 'Unassigned vehicle'}
              {route.plate_number_snapshot ? ` - ${route.plate_number_snapshot}` : ''}
              {route.run_number > 1 ? ` - Run ${route.run_number}` : ''}
            </h3>
            <p className="mt-1 text-xs text-gray-500">
              {exportedAt ? `Exported ${exportedAt}` : 'Not exported'}
              {route.total_distance_km === null ? '' : ` · ${route.total_distance_km} km`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`rounded px-2 py-0.5 text-xs font-medium ${
                route.status === 'completed'
                  ? 'bg-green-100 text-green-700'
                  : 'bg-gray-100 text-gray-600'
              }`}
            >
              {route.status}
            </span>
            <RouteExportButton routeId={route.id} />
          </div>
        </div>
        <div className="mt-3 grid gap-2 text-sm text-gray-700 sm:grid-cols-2">
          <span>Driver: {route.driver_name_snapshot ?? 'Unassigned'}</span>
          <span>Helper: {route.helper_name_snapshot ?? 'None'}</span>
        </div>
      </div>
      <div className="divide-y divide-gray-100">
        {stops.length === 0 && (
          <p className="px-4 py-3 text-sm text-gray-500">No stops on this route.</p>
        )}
        {stops.map((stop, index) => (
          <div key={stop.id} className="grid gap-2 px-4 py-3 md:grid-cols-[40px_1fr_auto]">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-gray-100 text-xs font-semibold text-gray-700">
              {index + 1}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-gray-950">
                {stop.student_name_snapshot}
                {stop.needs_booster ? (
                  <span className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-700">
                    Booster
                  </span>
                ) : null}
              </p>
              <p className="mt-0.5 flex items-center gap-1 text-xs text-gray-500">
                <MapPin size={12} />
                {stop.school_name_snapshot}
                {stop.school_address_snapshot ? ` · ${stop.school_address_snapshot}` : ''}
              </p>
              {stop.responsible_staff_name_snapshot ? (
                <p className="mt-0.5 text-xs text-gray-500">
                  Responsible: {stop.responsible_staff_name_snapshot}
                </p>
              ) : null}
            </div>
            <div className="text-left text-xs text-gray-500 md:text-right">
              {stop.dismissal_time_snapshot ? <p>{stop.dismissal_time_snapshot}</p> : null}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
