'use client';

import { format, parseISO } from 'date-fns';
import { useState, useTransition } from 'react';
import { lookUpDriveTimesAction } from '@/asp/_actions/waitlist';
import { WEEKDAYS } from '@/asp/_lib/utils/weekdays';
import type { WaitlistData } from './page-data';
import type { SchoolPlan } from './plan/summary';

function SchoolCard({ school, data }: { school: SchoolPlan; data: WaitlistData }) {
  const name = (id: string) => data.entries.find((entry) => entry.id === id)?.child_name ?? '';
  const prospect = data.prospects.find((p) => `prospect:${p.id}` === school.key);
  return (
    <li className="card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold text-[var(--text)]">
          {prospect?.name ?? data.schoolNames[school.key] ?? 'School'}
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
  const { plan } = data;
  const [message, setMessage] = useState('');
  const [pending, startTransition] = useTransition();
  const lookUp = () =>
    startTransition(async () => {
      const result = await lookUpDriveTimesAction();
      setMessage(
        `Looked up ${result.looked} drive times` +
          (result.failed ? `, ${result.failed} could not be found` : '') +
          (result.left > 0 ? `. ${result.left} more needed: look up again.` : '.') +
          (result.unplaced > 0
            ? ` ${result.unplaced} new ${result.unplaced === 1 ? 'school is' : 'schools are'} still not on the map: check the address (edit a family and type the school again with the right address).`
            : '')
      );
    });
  const dates = WEEKDAYS.flatMap((day) => {
    const date = plan.routeDates[day];
    return date ? [`${day} ${format(parseISO(date), 'MMM d')}`] : [];
  });
  return (
    <div className="space-y-3">
      <p className="text-sm text-[var(--muted)]">
        A seating plan from the latest route for each weekday ({dates.join(' · ') || 'none yet'}),
        seating as many children as fit and still reach the gym in time for class. A good plan, not
        a guaranteed best: offers are still made family by family.
      </p>
      {!plan.gymLocated && (
        <p className="text-sm text-red-700">
          Set the gym's address (route origin) in Settings so drive times can be measured.
        </p>
      )}
      {(plan.lookupsLeft > 0 || plan.unplaced > 0) && (
        <button
          type="button"
          disabled={pending}
          onClick={lookUp}
          className="rounded-md border border-gray-300 px-3 py-1.5 text-sm hover:bg-gray-50 disabled:opacity-60"
        >
          {pending
            ? 'Looking up…'
            : plan.lookupsLeft > 0
              ? `Look up drive times (${plan.lookupsLeft} needed)`
              : `Try placing ${plan.unplaced} new ${plan.unplaced === 1 ? 'school' : 'schools'} on the map again`}
        </button>
      )}
      {message && <p className="text-sm text-[var(--muted)]">{message}</p>}
      <ul className="space-y-3">
        {plan.schools.map((school) => (
          <SchoolCard key={school.key} school={school} data={data} />
        ))}
      </ul>
    </div>
  );
}
