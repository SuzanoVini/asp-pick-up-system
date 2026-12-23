'use client';

import Link from 'next/link';
import { confirmScheduleAction } from '@/asp/_actions/renewals';
import type { RenewalsData } from './page-data';
import { useChange } from './useChange';

type Props = Pick<RenewalsData, 'schedules' | 'unconfirmedSchools' | 'year'> & { isPast: boolean };

/** What was copied from the year before and may be different now. */
export function ToConfirm({ schedules, unconfirmedSchools, year, isPast }: Props) {
  const { error, busy, run } = useChange();
  if (isPast || (schedules.length === 0 && unconfirmedSchools.length === 0)) {
    return null;
  }
  return (
    <section className="card mb-5 p-4 text-sm" aria-label="To confirm">
      <h2 className="mb-2 text-base">To confirm for {year.name}</h2>
      {unconfirmedSchools.length > 0 && (
        <p>
          <Link
            href={`/asp/schools?year=${year.starts_on.slice(0, 4)}`}
            className="font-medium text-[var(--accent)] hover:underline"
          >
            School times
          </Link>
          : {unconfirmedSchools.join(', ')}
        </p>
      )}
      {schedules.length > 0 && (
        <ul className="mt-2 space-y-2">
          {schedules.map((rule) => (
            <li key={rule.id} className="flex flex-wrap items-center gap-2">
              <span>
                <span className="font-medium">{rule.name}</span>: {rule.type}
                {rule.days.length > 0 && ` (${rule.days.join(', ')})`}
                {rule.start_week && `, first week ${rule.start_week.toLowerCase()}`}
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => run(confirmScheduleAction(rule.id, true))}
                className="rounded bg-green-50 px-2 py-1 text-xs text-green-700 hover:bg-green-100"
              >
                Still the same
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => run(confirmScheduleAction(rule.id, false))}
                className="rounded bg-gray-50 px-2 py-1 text-xs text-gray-700 hover:bg-gray-100"
              >
                Not next year
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="mt-2 text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
