'use client';

import { format, parseISO } from 'date-fns';
import { ChevronDown, ChevronUp, Pencil, Trash2 } from 'lucide-react';
import type { Column } from '@/asp/_components/ui/DataTable';
import { StatusBadge } from '@/asp/_components/ui/StatusBadge';
import { DayMarks, FIT_LABELS, laterText } from './FitDays';
import type { WaitlistData, WaitlistRow } from './page-data';
import { entrySchool } from './school-name';

type Row = WaitlistRow & Record<string, unknown>;

export interface RowActions {
  busy: boolean;
  move: (row: WaitlistRow, position: number) => void;
  explain: (row: WaitlistRow) => void;
  offer: (row: WaitlistRow) => void;
  decline: (row: WaitlistRow) => void;
  enroll: (row: WaitlistRow) => void;
  edit: (row: WaitlistRow) => void;
  remove: (row: WaitlistRow) => void;
}

/** Runs a row's own button without also opening the row. */
const stop = (run: () => void) => (event: React.MouseEvent) => {
  event.stopPropagation();
  run();
};

const OPEN = ['waiting', 'offered'];
const shortDate = (date: string) => format(parseISO(date), 'MMM d');

function ChildCell({ row }: { row: WaitlistRow }) {
  return (
    <div className="whitespace-normal">
      <span className="font-medium">{row.child_name}</span>
      {row.parent_name && <p className="text-xs text-[var(--muted)]">{row.parent_name}</p>}
      {row.start_on && (
        <p className="text-xs text-[var(--muted)]">From {shortDate(row.start_on)}</p>
      )}
      {row.notes && <p className="text-xs text-[var(--muted)]">{row.notes}</p>}
      {row.tags.length > 0 && (
        <p className="mt-1 flex flex-wrap gap-1">
          {row.tags.map((tag) => (
            <span key={tag} className="rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-800">
              {tag}
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

interface PositionCellProps {
  row: WaitlistRow;
  last: number;
  actions: RowActions;
}

/** The family's number in line, with arrows to move it. Only waiting families have one. */
function PositionCell({ row, last, actions }: PositionCellProps) {
  const { place } = row;
  if (place === null) {
    return <span className="text-[var(--muted)]">-</span>;
  }
  const arrow = (label: string, to: number, Icon: typeof ChevronUp) => (
    <button
      type="button"
      disabled={actions.busy || to < 1 || to > last}
      onClick={stop(() => actions.move(row, to))}
      aria-label={`Move ${row.child_name} ${label}, to position ${to}`}
      className="flex h-6 w-6 items-center justify-center rounded text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--text)] disabled:opacity-30"
    >
      <Icon size={16} />
    </button>
  );
  return (
    <div className="flex items-center gap-2">
      <div className="min-w-10">
        <span className="num text-2xl font-semibold leading-none text-[var(--navy)]">{place}</span>
        {row.manual_position !== null && (
          <p className="mt-1 text-xs text-[var(--muted)]">By hand</p>
        )}
      </div>
      <div>
        {arrow('up', place - 1, ChevronUp)}
        {arrow('down', place + 1, ChevronDown)}
      </div>
    </div>
  );
}

/** How well the family fits the routes, which opens the reasons. */
function FitCell({ row, actions }: { row: WaitlistRow; actions: RowActions }) {
  if (!OPEN.includes(row.status)) {
    return row.intended_days?.join(', ') || '-';
  }
  const { label: level, style } = FIT_LABELS[row.fitLevel];
  // Never as good as certain while something it rests on can still change.
  const open = row.assumes.length > 0 && ['all', 'some'].includes(row.fitLevel);
  const label = open ? `${level}, to confirm` : level;
  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={stop(() => actions.explain(row))}
        aria-label={`${label}: why, for ${row.child_name}`}
        className={`text-sm font-medium underline decoration-dotted underline-offset-4 ${style}`}
      >
        {label}
      </button>
      <DayMarks fit={row.fit} days={row.intended_days ?? []} />
      {row.later && <p className="text-xs text-[var(--navy-ink)]">{laterText(row.later)}</p>}
    </div>
  );
}

function StatusCell({ row, today }: { row: WaitlistRow; today: string }) {
  return (
    <div className="flex flex-col items-start gap-1">
      <StatusBadge status={row.status} />
      {row.status === 'offered' && row.offered_days && (
        <span className="text-xs text-[var(--muted)]">{row.offered_days.join(', ')}</span>
      )}
      {row.status === 'offered' && row.reply_by && (
        <span
          className={`text-xs ${row.reply_by < today ? 'font-medium text-red-700' : 'text-[var(--muted)]'}`}
        >
          {row.reply_by < today ? 'Overdue' : `Reply by ${shortDate(row.reply_by)}`}
        </span>
      )}
    </div>
  );
}

const button = 'rounded px-2 py-1 text-xs';

function ActionsCell({ row, actions }: { row: WaitlistRow; actions: RowActions }) {
  const open = OPEN.includes(row.status);
  return (
    <div className="flex gap-1">
      {row.status === 'waiting' && !row.isRequest && row.fit && (
        <button
          type="button"
          onClick={stop(() => actions.offer(row))}
          className={`${button} bg-[var(--navy-50)] text-[var(--navy-ink)] hover:bg-[var(--navy-100)]`}
        >
          Offer
        </button>
      )}
      {row.isRequest && open && (
        <button
          type="button"
          onClick={stop(() => actions.offer(row))}
          className={`${button} bg-green-50 text-green-700 hover:bg-green-100`}
        >
          Accept
        </button>
      )}
      {!row.isRequest && open && (row.school_id || row.prospect_id) && (
        // An older entry with only a typed school is linked to a school (edit) before enrolling.
        <button
          type="button"
          onClick={stop(() => actions.enroll(row))}
          className={`${button} bg-green-50 text-green-700 hover:bg-green-100`}
        >
          Enroll
        </button>
      )}
      {open && (
        <button
          type="button"
          onClick={stop(() => actions.decline(row))}
          className={`${button} bg-gray-50 text-gray-700 hover:bg-gray-100`}
        >
          Decline
        </button>
      )}
      {row.status !== 'enrolled' && (
        <button
          type="button"
          onClick={stop(() => actions.edit(row))}
          className="rounded p-1 text-gray-400 hover:text-gray-600"
          aria-label={`Edit ${row.child_name}`}
        >
          <Pencil size={16} />
        </button>
      )}
      <button
        type="button"
        onClick={stop(() => actions.remove(row))}
        className="rounded p-1 text-gray-400 hover:text-red-600"
        aria-label={`Delete ${row.child_name}`}
      >
        <Trash2 size={16} />
      </button>
    </div>
  );
}

export function waitlistColumns(
  data: Pick<WaitlistData, 'plan' | 'today' | 'schoolNames' | 'prospects'>,
  actions: RowActions
): Column<Row>[] {
  const last = Object.keys(data.plan.places).length;
  return [
    {
      key: 'place',
      label: 'Position',
      render: (r) => <PositionCell row={r} last={last} actions={actions} />,
    },
    { key: 'child_name', label: 'Child', sortable: true, render: (r) => <ChildCell row={r} /> },
    {
      key: 'school_name',
      label: 'School',
      render: (r) => {
        const { name, note } = entrySchool(data, r);
        return (
          <div className="whitespace-normal">
            {name}
            {note && <p className="text-xs text-[var(--muted)]">{note}</p>}
          </div>
        );
      },
    },
    {
      key: 'intended_days',
      label: 'Route fit',
      render: (r) => <FitCell row={r} actions={actions} />,
    },
    {
      key: 'waitlisted_on',
      label: 'Added',
      sortable: true,
      render: (r) => shortDate(r.waitlisted_on),
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      render: (r) => <StatusCell row={r} today={data.today} />,
    },
    { key: 'actions', label: '', render: (r) => <ActionsCell row={r} actions={actions} /> },
  ];
}
