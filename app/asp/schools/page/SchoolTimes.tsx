'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { updateSchoolAction } from '@/asp/_actions/schools';
import type { ListedSchool } from './page-data';
import { WeekdayTimes, type WeekdayTimeValues } from './WeekdayTimes';

type School = ListedSchool;

interface TimeInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
}

function TimeInput({ label, value, onChange }: TimeInputProps) {
  return (
    <label className="text-xs text-gray-600">
      {label}
      <input
        type="time"
        required
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="block rounded-md border border-gray-300 px-2 py-1 text-sm"
      />
    </label>
  );
}

function SchoolTimesRow({ school, yearId }: { school: School; yearId: string | undefined }) {
  const router = useRouter();
  const [normal, setNormal] = useState(school.standard_dismissal_time?.slice(0, 5) ?? '');
  const [early, setEarly] = useState(school.early_dismissal_time?.slice(0, 5) ?? '');
  const [weekdays, setWeekdays] = useState(school.weekday_dismissal_times as WeekdayTimeValues);
  const [message, setMessage] = useState('');

  async function save() {
    const result = await updateSchoolAction(
      school.id,
      {
        standard_dismissal_time: normal,
        early_dismissal_time: early,
        weekday_dismissal_times: weekdays,
      },
      yearId
    );
    const problem = result.error && Object.values(result.error).flat()[0];
    setMessage(problem ?? 'Saved');
    router.refresh();
  }

  return (
    <form action={save} className="space-y-2 border-t border-gray-100 py-3">
      <p className="text-sm font-medium">{school.name}</p>
      <div className="flex flex-wrap items-end gap-3">
        <TimeInput label="Normal" value={normal} onChange={setNormal} />
        <TimeInput label="Early dismissal" value={early} onChange={setEarly} />
        <WeekdayTimes schoolName={school.name} value={weekdays} onChange={setWeekdays} />
        <button
          type="submit"
          className="rounded-md border border-gray-300 px-3 py-1 text-sm hover:bg-gray-50"
        >
          {school.confirmed ? 'Save' : 'Confirm'}
        </button>
        <span role="status" className="text-xs text-gray-500">
          {message || (school.confirmed ? '' : 'Not confirmed yet')}
        </span>
      </div>
    </form>
  );
}

/** Every school's pickup times in one place. */
export function SchoolTimes({
  schools,
  yearId,
}: {
  schools: School[];
  yearId: string | undefined;
}) {
  const active = schools.filter((school) => school.status === 'active');
  return (
    <section className="rounded-lg border border-gray-200 bg-white p-6">
      <h3 className="text-lg font-semibold">School times</h3>
      <p className="mb-3 text-xs text-gray-500">
        Tick &quot;Finishes at a different time on some days&quot; only for a school that does,
        every week.
      </p>
      {active.map((school) => (
        // Keyed by the last save too, so fresh times from the server replace what the row held.
        <SchoolTimesRow key={`${school.id}-${school.updated_at}`} school={school} yearId={yearId} />
      ))}
    </section>
  );
}
