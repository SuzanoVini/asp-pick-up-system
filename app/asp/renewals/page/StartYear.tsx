'use client';

import { useState } from 'react';
import { startYearAction } from '@/asp/_actions/renewals';
import { addDays } from '@/asp/_lib/utils/dates';
import { useChange } from './useChange';

interface StartYearProps {
  year: { id: string; name: string; starts_on: string };
  toAsk: number;
  today: string;
}

/** Mid June, or two weeks from now when that has passed. */
function usualReplyBy(startsOn: string, today: string) {
  const june = `${startsOn.slice(0, 4)}-06-15`;
  return june > today ? june : addDays(today, 14);
}

/** Opens a year: everyone enrolled to the end of the one before is held a seat and asked. */
export function StartYear({ year, toAsk, today }: StartYearProps) {
  const [replyBy, setReplyBy] = useState(usualReplyBy(year.starts_on, today));
  const { error, busy, run } = useChange();
  return (
    <section className="card mb-6 max-w-prose p-5">
      <h2 className="text-lg">Start {year.name}</h2>
      <p className="mt-2 text-sm">
        {toAsk === 0
          ? 'Nobody is enrolled to the end of the year before yet.'
          : `${toAsk} ${toAsk === 1 ? 'child is' : 'children are'} enrolled to the end of the year before. Each keeps the same school and days as "No answer yet", with the seat held until you record an answer.`}
      </p>
      <p className="mt-2 text-sm text-[var(--muted)]">
        School times are copied to confirm. Today&apos;s routes don&apos;t change.
      </p>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="text-sm font-medium">
          Families answer by
          <input
            type="date"
            value={replyBy}
            min={today}
            onChange={(event) => setReplyBy(event.target.value)}
            className="form-input mt-1"
          />
        </label>
        <button
          type="button"
          disabled={busy || toAsk === 0}
          onClick={() => run(startYearAction(year.id, replyBy))}
          className="btn btn-primary"
        >
          Start {year.name}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
