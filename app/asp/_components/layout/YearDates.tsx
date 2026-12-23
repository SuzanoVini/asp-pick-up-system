'use client';

import { useState } from 'react';
import { saveYearDatesAction } from '@/asp/_actions/school-years';
import type { YearChoice } from '@/asp/_lib/services/school-year';
import { yearName } from '@/asp/_lib/utils/school-year';

type Year = YearChoice['years'][number];

function YearRow({ year }: { year: Year }) {
  const [message, setMessage] = useState('');

  async function save(form: FormData) {
    const result = await saveYearDatesAction(year.id, Object.fromEntries(form));
    setMessage(result.error ?? 'Saved');
  }

  return (
    <form action={save} className="flex flex-wrap items-end gap-3 border-t border-gray-100 py-3">
      <p className="num w-20 pb-1.5 text-sm font-medium">{yearName(year)}</p>
      {(['starts_on', 'ends_on'] as const).map((name) => (
        <label key={name} className="text-xs text-gray-600">
          {name === 'starts_on' ? 'First day' : 'Last day'}
          <input
            type="date"
            name={name}
            required
            defaultValue={year[name]}
            className="block rounded-md border border-gray-300 px-2 py-1 text-sm"
          />
        </label>
      ))}
      <button
        type="submit"
        className="rounded-md border border-gray-300 px-3 py-1 text-sm hover:bg-gray-50"
      >
        {year.dates_confirmed ? 'Save' : 'Confirm'}
      </button>
      <span role="status" className="text-xs text-gray-500">
        {message || (year.dates_confirmed ? '' : 'Not confirmed yet')}
      </span>
    </form>
  );
}

/** The first and last day of each school year that isn't over. */
export function YearDates({ choice }: { choice: YearChoice }) {
  return (
    <section className="rounded-lg border border-gray-200 bg-white p-6">
      <h3 className="text-lg font-semibold">School years</h3>
      <p className="mb-3 text-xs text-gray-500">
        Children who start on a year&apos;s first day or stay to its last move with these dates.
      </p>
      {choice.years
        .filter((year) => year.ends_on >= choice.today)
        .map((year) => (
          <YearRow key={`${year.id}-${year.updated_at}`} year={year} />
        ))}
    </section>
  );
}
