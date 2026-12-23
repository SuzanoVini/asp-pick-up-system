'use client';

import { type FormEvent, useState } from 'react';
import { acceptRequestAction, offerPlaceAction } from '@/asp/_actions/waitlist-offers';
import { Modal } from '@/asp/_components/ui/Modal';
import { Checkbox, TextField } from '@/asp/_components/ui/RecordForm/fields';
import type { DayOfWeek } from '@/asp/_lib/engine/types';
import type { WaitlistData, WaitlistRow } from './page-data';
import { problemText } from './plan/fit-text';
import type { DayFit } from './plan/fits';
import { daysWithSeat } from './plan/outlook';

interface DayChoiceProps {
  that: DayFit;
  /** The van with a seat; null without one. */
  van: string | null | undefined;
  checked: boolean;
  onChange: (on: boolean) => void;
}

function DayChoice({ that, van, checked, onChange }: DayChoiceProps) {
  const without = problemText(that) || 'The school needs more children to start';
  return (
    <li className="flex flex-wrap items-baseline gap-x-3">
      <Checkbox checked={checked} onChange={onChange}>
        {that.day}
      </Checkbox>
      <span className={`text-sm ${van === null ? 'text-amber-800' : 'text-green-800'}`}>
        {van === null ? without : (van ?? 'Seat found')}
      </span>
    </li>
  );
}

function Consequences({ over, left, row }: { over: string[]; left: string[]; row: WaitlistRow }) {
  return (
    <div aria-live="polite" className="space-y-1 text-sm text-[var(--muted)]">
      {over.length > 0 && (
        <p className="text-amber-800">
          No seat on {over.join(', ')}: {row.isRequest ? 'accepting' : 'offering'} that goes over
          what the routes can take.
        </p>
      )}
      {left.length > 0 && (
        <p>
          {left.join(', ')} {left.length === 1 ? 'stays' : 'stay'} on the list
          {!row.isRequest && ' once they enroll'}.
        </p>
      )}
      {row.assumes.map((text) => (
        <p key={text}>{text}</p>
      ))}
    </div>
  );
}

interface OfferFormProps {
  row: WaitlistRow;
  data: WaitlistData;
  onClose: () => void;
}

/** A request swapped for the seat the child has now is judged by what is free without it. */
function answerFor(row: WaitlistRow) {
  const fit = row.later?.kind === 'swap' ? row.later.fit : row.fit;
  return { fit, seats: daysWithSeat(fit), asked: fit?.days.map(({ day }) => day) ?? [] };
}

/**
 * Which days to give a family: the ones with a seat are ticked. A new family gets an offer to answer;
 * an enrolled child's request is accepted right away, in place of the seat they have.
 */
export function OfferForm({ row, data, onClose }: OfferFormProps) {
  const { fit, seats, asked } = answerFor(row);
  const [days, setDays] = useState<string[]>(seats.length > 0 ? seats : asked);
  const [from, setFrom] = useState(row.start_on ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    const chosen = asked.filter((day) => days.includes(day)) as DayOfWeek[];
    const result: { error?: string } = await (row.isRequest
      ? acceptRequestAction(row.id, { days: chosen, seen: seats, from })
      : offerPlaceAction(row.id, { days: chosen, seen: seats })
    ).catch(() => ({ error: 'Could not save. Try again.' }));
    setSaving(false);
    if (result.error) {
      setError(result.error);
    } else {
      onClose();
    }
  };

  const action = row.isRequest ? 'Accept' : 'Offer';
  return (
    <Modal title={`${action} ${row.child_name}'s days`} onClose={onClose}>
      <form onSubmit={(event) => void submit(event)} className="space-y-4">
        <ul className="space-y-2">
          {fit?.days.map((that) => (
            <DayChoice
              key={that.day}
              that={that}
              van={seats.includes(that.day) ? data.plan.trips[that.seat?.trip ?? ''] : null}
              checked={days.includes(that.day)}
              onChange={(on) =>
                setDays((now) => (on ? [...now, that.day] : now.filter((d) => d !== that.day)))
              }
            />
          ))}
        </ul>
        {row.isRequest && (
          <TextField
            label={`From (empty: ${data.future ? 'the first day of the year' : 'tomorrow'})`}
            type="date"
            value={from}
            onChange={setFrom}
            error={undefined}
          />
        )}
        <Consequences
          over={days.filter((day) => !seats.includes(day))}
          left={asked.filter((day) => !days.includes(day))}
          row={row}
        />
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} className="btn btn-secondary">
            Cancel
          </button>
          <button type="submit" disabled={saving || days.length === 0} className="btn btn-primary">
            {saving ? 'Saving...' : action}
          </button>
        </div>
      </form>
    </Modal>
  );
}
