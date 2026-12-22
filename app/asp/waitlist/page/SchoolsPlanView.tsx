import { WEEKDAYS } from '@/asp/_lib/utils/weekdays';
import type { WaitlistData } from './page-data';
import type { SchoolPlan } from './plan/summary';
import { schoolNameOf } from './school-name';

function SchoolCard({ school, data }: { school: SchoolPlan; data: WaitlistData }) {
  const name = (id: string) => data.entries.find((entry) => entry.id === id)?.child_name ?? '';
  return (
    <li className="card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold text-[var(--text)]">
          {schoolNameOf(data, school.key)}
          {!school.served && (
            <span className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-800">
              Not served yet
            </span>
          )}
        </h3>
        <span className="text-sm text-[var(--muted)]">
          {school.seatedCount} of {school.demand}{' '}
          {school.demand === 1 ? 'child fits' : 'children fit'}
        </span>
      </div>
      {WEEKDAYS.filter((day) => school.seated[day]?.length).map((day) => {
        const seats = school.seated[day] ?? [];
        const trips = [...new Set(seats.map((seat) => seat.trip))];
        return trips.map((trip) => (
          <p key={`${day}-${trip}`} className="mt-1 text-sm">
            <span className="font-medium">
              {day} · {data.plan.trips[trip] ?? 'Trip'}:
            </span>{' '}
            {seats
              .filter((seat) => seat.trip === trip)
              .map((seat) => name(seat.child))
              .join(', ')}
          </p>
        ));
      })}
      {school.reason && <p className="mt-2 text-sm text-amber-800">{school.reason}</p>}
    </li>
  );
}

/** The seating plan, school by school: who fits on which weekday's route, and why not. */
export function SchoolsPlanView({ data }: { data: WaitlistData }) {
  return (
    <ul className="space-y-3">
      {data.plan.schools.map((school) => (
        <SchoolCard key={school.key} school={school} data={data} />
      ))}
      {data.plan.schools.length === 0 && (
        <li className="card p-4 text-sm text-[var(--muted)]">No school has a family waiting.</li>
      )}
    </ul>
  );
}
