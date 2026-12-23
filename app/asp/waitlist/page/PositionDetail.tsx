'use client';

import { format, parseISO } from 'date-fns';
import { type FormEvent, useState, useTransition } from 'react';
import { whoseSeatAction } from '@/asp/_actions/waitlist-offers';
import { Modal } from '@/asp/_components/ui/Modal';
import { FIT_LABELS, FitTable, laterText } from './FitDays';
import type { WaitlistData, WaitlistRow } from './page-data';
import { entrySchool, schoolNameOf } from './school-name';

interface MoveProps {
  row: WaitlistRow;
  waiting: number;
  busy: boolean;
  onMove: (position: number | null) => void;
}

function MoveForm({ row, waiting, busy, onMove }: MoveProps) {
  const [position, setPosition] = useState(String(row.place ?? 1));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onMove(Number(position));
  };
  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
      <label className="text-sm font-medium">
        Move to position
        <input
          type="number"
          min={1}
          max={waiting}
          required
          value={position}
          onChange={(event) => setPosition(event.target.value)}
          className="form-input mt-1 w-24"
        />
      </label>
      <button type="submit" disabled={busy} className="btn btn-secondary">
        Move
      </button>
      {row.manual_position !== null && (
        <button
          type="button"
          disabled={busy}
          onClick={() => onMove(null)}
          className="btn btn-secondary"
        >
          Back to automatic{row.automaticPlace ? ` (about #${row.automaticPlace})` : ''}
        </button>
      )}
    </form>
  );
}

/** What puts the family where it is, in the order the rules look at it. */
function Criteria({ row, data }: { row: WaitlistRow; data: WaitlistData }) {
  const school = data.plan.schools.find(
    (s) => s.key === (row.school_id ?? `prospect:${row.prospect_id}`)
  );
  const rules: [string, string][] = [
    ['Fit on the routes', FIT_LABELS[row.fitLevel].label],
    [
      'Children this school can seat',
      school ? `${school.seatedCount} of ${school.demand} waiting or offered` : 'No school linked',
    ],
  ];
  if (school && !school.served) {
    rules.push([
      'New school',
      `${school.demand + school.enrolled} of the ${data.plan.minimum} children needed to start`,
    ]);
  }
  if (data.siblingsFirst) {
    rules.push(['Sibling enrolled', row.tags.includes('Sibling enrolled') ? 'Yes' : 'No']);
  }
  rules.push(['Added', format(parseISO(row.waitlisted_on), 'MMM d, yyyy')]);
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
      {rules.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-[var(--muted)]">{label}</dt>
          <dd className="font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** What would make room, whose seat it could be, and what the answer takes for granted. */
function Room({ row, data }: { row: WaitlistRow; data: WaitlistData }) {
  const [names, setNames] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [asking, startAsking] = useTransition();
  if (!row.later && row.assumes.length === 0) {
    return null;
  }
  const ask = () =>
    startAsking(async () => {
      const found = await whoseSeatAction(row.id).catch(() => null);
      setFailed(found === null);
      setNames(found);
    });
  return (
    <section className="space-y-1 text-sm">
      {row.later && <p className="font-medium">{laterText(row.later)}.</p>}
      {row.later?.kind === 'renew' && !names && (
        <button type="button" onClick={ask} disabled={asking} className="btn btn-secondary">
          {asking ? 'Checking each family…' : `Whose seat? (${data.unanswered} unanswered)`}
        </button>
      )}
      <div aria-live="polite">
        {failed && <p className="text-red-700">The check did not finish. Try again.</p>}
        {names && (
          <p>
            {names.length > 0
              ? `Any one of these is enough: ${names.join(', ')}.`
              : 'It takes more than one family not coming back.'}
          </p>
        )}
      </div>
      {row.assumes.map((text) => (
        <p key={text} className="text-[var(--muted)]">
          {text}
        </p>
      ))}
    </section>
  );
}

interface PositionDetailProps {
  row: WaitlistRow;
  data: WaitlistData;
  busy: boolean;
  error: string;
  onMove: (position: number | null) => void;
  onClose: () => void;
}

/** Why a family is where it is on the list, day by day, and the controls to move it. */
export function PositionDetail({ row, data, busy, error, onMove, onClose }: PositionDetailProps) {
  const waiting = Object.keys(data.plan.places).length;
  const school = entrySchool(data, row);
  const contact = [row.parent_name, row.parent_phone, row.parent_email].filter(Boolean).join(' · ');
  return (
    <Modal title={row.child_name} onClose={onClose}>
      <div className="space-y-6">
        <div>
          {row.place && (
            <p className="text-2xl font-semibold text-[var(--navy)]">
              Position {row.place} <span className="text-base font-normal">of {waiting}</span>
            </p>
          )}
          <p className="text-sm text-[var(--muted)]">
            {school.name}
            {school.note && ` (${school.note.toLowerCase()})`}
            {contact && ` · ${contact}`}
          </p>
          {row.manual_position !== null && (
            <p className="mt-1 text-sm">
              Moved by hand. The rules alone would put this family at about #{row.automaticPlace}.
            </p>
          )}
        </div>
        <section>
          <h3 className="mb-2 text-sm">What decides the position</h3>
          <Criteria row={row} data={data} />
        </section>
        <Room row={row} data={data} />
        <section>
          <h3 className="mb-1 text-sm">Day by day</h3>
          {row.fit ? (
            <FitTable
              fit={row.fit}
              trips={data.plan.trips}
              deadline={data.plan.deadline}
              schoolName={(key) => schoolNameOf(data, key)}
            />
          ) : (
            <p className="text-sm text-[var(--muted)]">
              Edit this family and choose a school to check the routes.
            </p>
          )}
          {row.fit?.waitsForSchool && row.fit.days.some((day) => day.seat) && (
            <p className="mt-2 text-sm text-[var(--muted)]">
              These seats count only once enough children can ride to start the school.
            </p>
          )}
        </section>
        {row.status === 'waiting' && (
          <MoveForm key={row.place} row={row} waiting={waiting} busy={busy} onMove={onMove} />
        )}
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
