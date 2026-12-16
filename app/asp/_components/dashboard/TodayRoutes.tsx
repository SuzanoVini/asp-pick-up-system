import Link from 'next/link';
import { formatTime } from '@/asp/_lib/utils/times';
import { summarizeTrips } from './today-routes';

interface TodayRoutesProps {
  seats: Parameters<typeof summarizeTrips>[0];
  date: string;
  /** The usual pickup time; any other is marked yellow, as on the PDF. */
  plainTime: string;
  /** Seated children who should not be on the route, with why. */
  notComing?: ReadonlyMap<string, string>;
}

/** The day's trips at a glance: who drives, and which children each collects from which school. */
export function TodayRoutes({ seats, date, plainTime, notComing }: TodayRoutesProps) {
  const trips = summarizeTrips(seats, notComing);
  return (
    <section className="mt-8">
      <div className="mb-3 flex items-baseline justify-between">
        <h2>Routes</h2>
        <Link
          href={`/asp/route-management?date=${date}`}
          className="text-sm text-[var(--accent)] hover:underline"
        >
          Open Route Management
        </Link>
      </div>
      {trips.length === 0 ? (
        <p className="card p-4 text-sm text-[var(--muted)]">
          No children are seated for this day yet.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {trips.map((trip) => (
            <div key={trip.id} className="card p-4">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-base text-[var(--navy)]">{trip.name}</h3>
                <p className="text-sm text-[var(--muted)]">
                  {trip.driver ?? 'No driver'}
                  {trip.helper && ` · ${trip.helper}`}
                </p>
              </div>
              <ul className="space-y-1.5 text-sm">
                {trip.stops.map((stop) => (
                  <li key={`${stop.school}-${stop.time}`} className="flex gap-3">
                    <span
                      className={`num w-16 shrink-0 ${
                        stop.time && stop.time.slice(0, 5) !== plainTime.slice(0, 5)
                          ? 'rounded bg-yellow-200 px-1 font-medium'
                          : 'text-[var(--muted)]'
                      }`}
                    >
                      {formatTime(stop.time) || '-'}
                    </span>
                    <span>
                      <span className="font-medium">{stop.school}</span>
                      {stop.children.length > 0 && (
                        <span className="text-[var(--muted)]"> · {stop.children.join(', ')}</span>
                      )}
                      {stop.notComing.map((child) => (
                        <span key={child.name} className="block font-medium text-red-700">
                          <s>{child.name}</s> should not be on this trip ({child.reason})
                        </span>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
