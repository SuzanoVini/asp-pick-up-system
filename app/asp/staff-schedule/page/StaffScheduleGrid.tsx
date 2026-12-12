'use client';

import { format, parseISO } from 'date-fns';
import { useTransition } from 'react';
import { toggleAvailability } from '@/asp/_actions/staff-schedule';
import type { StaffWeek } from './page-data';

type StaffDay = StaffWeek['staff'][number]['days'][number];

function DayCell({ staffId, day }: { staffId: string; day: StaffDay }) {
  const [isPending, startTransition] = useTransition();
  const { date, isWorking, trips } = day;
  return (
    <td className="px-2 py-1 text-center">
      <button
        type="button"
        aria-pressed={isWorking}
        onClick={() => startTransition(() => toggleAvailability(staffId, date, !isWorking))}
        disabled={isPending}
        className={`inline-block w-full rounded px-2 py-1 text-xs font-medium transition ${
          isWorking
            ? 'bg-green-100 text-green-800 hover:bg-green-200'
            : 'bg-gray-100 text-gray-400 hover:bg-gray-200'
        }`}
      >
        {isWorking ? 'Working' : 'Off'}
      </button>
      {[...new Set(trips)].map((trip) => (
        <div key={trip} className="mt-0.5 text-[10px] text-blue-600">
          {trip}
        </div>
      ))}
    </td>
  );
}

/** Who works each day. Clicking a day changes that date only. */
export function StaffScheduleGrid({ dates, staff }: Pick<StaffWeek, 'dates' | 'staff'>) {
  return (
    <div className="overflow-x-auto rounded-lg border border-gray-200">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-200 bg-gray-50">
            <th className="px-3 py-2 text-left font-medium text-gray-700">Staff</th>
            <th className="px-1 py-2 text-center text-xs font-medium text-gray-500">Role</th>
            {dates.map((date) => (
              <th key={date} className="px-2 py-2 text-center font-medium text-gray-700">
                {format(parseISO(date), 'EEE MM/dd')}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {staff.map((member) => (
            <tr key={member.id} className="border-b border-gray-100">
              <td className="px-3 py-2 font-medium text-gray-900">{member.name}</td>
              <td className="px-1 py-2 text-center text-xs text-gray-500">{member.roles}</td>
              {member.days.map((day) => (
                <DayCell key={day.date} staffId={member.id} day={day} />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
