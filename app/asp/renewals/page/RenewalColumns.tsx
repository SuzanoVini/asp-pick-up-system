'use client';

import { format, parseISO } from 'date-fns';
import { answerRenewalAction, setPaperworkAction, setReplyByAction } from '@/asp/_actions/renewals';
import type { Column } from '@/asp/_components/ui/DataTable';
import { StatusBadge } from '@/asp/_components/ui/StatusBadge';
import type { RenewalRow } from './page-data';

export type ListRow = RenewalRow & Record<string, unknown>;

interface Actions {
  today: string;
  busy: boolean;
  readOnly: boolean;
  run: (save: Promise<{ error?: string }>) => void;
  change: (row: RenewalRow) => void;
}

const REASONS: Record<string, string> = {
  not_returning: 'Not returning',
  no_reply: 'No reply',
  mistake: 'Added by mistake',
};
const BADGES = {
  overdue: { status: 'cancelled', label: 'Overdue' },
  waiting: { status: 'pending', label: 'No answer yet' },
  coming: { status: 'active', label: 'Coming' },
  not_coming: { status: 'former', label: 'Not coming' },
};
const day = (date: string) => format(parseISO(date), 'MMM d');

function ChildCell({ row }: { row: RenewalRow }) {
  return (
    <div className="whitespace-normal">
      <span className="font-medium">{row.name}</span>
      {row.siblings.length > 0 && (
        <p className="text-xs text-[var(--muted)]">Sibling of {row.siblings.join(', ')}</p>
      )}
      {row.highSchool && <p className="text-xs text-amber-800">May start high school</p>}
    </div>
  );
}

function WeekCell({ row }: { row: RenewalRow }) {
  return (
    <div className="whitespace-normal">
      {row.days.join(', ')}
      {row.request && (
        <p className="text-xs text-amber-800">
          Waiting for {row.request.days.join(', ')}
          {row.request.school && ` at ${row.request.school}`}
        </p>
      )}
    </div>
  );
}

function AnswerCell({ row, actions }: { row: RenewalRow; actions: Actions }) {
  const badge = BADGES[row.answer];
  const open = row.answer === 'overdue' || row.answer === 'waiting';
  return (
    <div className="space-y-1">
      <StatusBadge status={badge.status} labels={{ [badge.status]: badge.label }} />
      {open && (
        <label className="block text-xs text-[var(--muted)]">
          Answer by{' '}
          <input
            type="date"
            // Saves once a full date is there, not while it is typed.
            key={row.reply_by}
            defaultValue={row.reply_by ?? ''}
            disabled={actions.readOnly}
            aria-label={`${row.name}: answer by`}
            onBlur={(event) => {
              const { value } = event.target;
              if (value && value !== row.reply_by) {
                actions.run(setReplyByAction(row.id, value));
              }
            }}
            className="rounded border border-[var(--control-border)] px-1 py-0.5"
          />
        </label>
      )}
      {open && (
        <p className="text-xs text-[var(--muted)]">
          {row.asked_on ? `Asked ${day(row.asked_on)}` : 'Not asked yet'}
        </p>
      )}
      {row.answer === 'not_coming' && row.closed_reason && (
        <p className="text-xs text-[var(--muted)]">
          {REASONS[row.closed_reason] ?? 'Left the program'}
        </p>
      )}
      {row.answer === 'coming' && (
        <label className="flex items-center gap-1.5 text-xs">
          <input
            type="checkbox"
            checked={row.paperwork_done_on !== null}
            disabled={actions.busy || actions.readOnly}
            onChange={(event) => actions.run(setPaperworkAction(row.id, event.target.checked))}
          />
          Paperwork done
        </label>
      )}
    </div>
  );
}

const small = 'rounded px-2 py-1 text-xs disabled:opacity-50';

function ActionsCell({ row, actions }: { row: RenewalRow; actions: Actions }) {
  const answer = (said: 'coming' | 'waiting' | 'not_coming', reason?: string) =>
    actions.run(
      answerRenewalAction(row.id, {
        answer: said,
        reason: (reason ?? null) as 'not_returning' | null,
      })
    );
  if (row.answer === 'not_coming') {
    return (
      <button
        type="button"
        disabled={actions.busy}
        onClick={() => answer('coming')}
        className={`${small} bg-gray-50 text-gray-700 hover:bg-gray-100`}
      >
        Take back: coming
      </button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-1">
      {row.answer !== 'coming' && (
        <button
          type="button"
          disabled={actions.busy}
          onClick={() => answer('coming')}
          className={`${small} bg-green-50 text-green-700 hover:bg-green-100`}
        >
          Coming
        </button>
      )}
      <button
        type="button"
        disabled={actions.busy}
        onClick={() => actions.change(row)}
        className={`${small} bg-[var(--navy-50)] text-[var(--navy-ink)] hover:bg-[var(--navy-100)]`}
      >
        {row.answer === 'coming' ? 'Change' : 'Coming, with changes'}
      </button>
      <select
        value=""
        disabled={actions.busy}
        aria-label={`${row.name} is not coming`}
        onChange={(event) => answer('not_coming', event.target.value)}
        className={`${small} bg-gray-50 text-gray-700`}
      >
        <option value="">Not coming</option>
        {Object.entries(REASONS).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function renewalColumns(actions: Actions): Column<ListRow>[] {
  return [
    { key: 'name', label: 'Child', sortable: true, render: (row) => <ChildCell row={row} /> },
    { key: 'school', label: 'School', sortable: true },
    { key: 'days', label: 'Days', render: (row) => <WeekCell row={row} /> },
    { key: 'answer', label: 'Answer', render: (row) => <AnswerCell row={row} actions={actions} /> },
    {
      key: 'actions',
      label: '',
      render: (row) => (actions.readOnly ? null : <ActionsCell row={row} actions={actions} />),
    },
  ];
}
