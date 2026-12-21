'use client';

import { format, parseISO } from 'date-fns';
import { Pencil, Trash2 } from 'lucide-react';
import type { Column } from '@/asp/_components/ui/DataTable';
import { StatusBadge } from '@/asp/_components/ui/StatusBadge';
import type { DayOfWeek } from '@/asp/_lib/engine/types';
import type { WaitlistData, WaitlistRow } from './page-data';

type Row = WaitlistRow & Record<string, unknown>;

export interface RowActions {
  offer: (row: WaitlistRow) => void;
  decline: (row: WaitlistRow) => void;
  enroll: (row: WaitlistRow) => void;
  edit: (row: WaitlistRow) => void;
  remove: (row: WaitlistRow) => void;
}

const OPEN = ['waiting', 'offered'];
const shortDate = (date: string) => format(parseISO(date), 'MMM d');

function ChildCell({ row }: { row: WaitlistRow }) {
  return (
    <div className="whitespace-normal">
      <span className="font-medium">{row.child_name}</span>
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

function DaysCell({ row, seated }: { row: WaitlistRow; seated: DayOfWeek[] }) {
  const days = row.intended_days ?? [];
  if (days.length === 0) {
    return '-';
  }
  if (!OPEN.includes(row.status)) {
    return days.join(', ');
  }
  // Green where the seating plan has a seat for the child that day, amber where it doesn't.
  return (
    <span className="flex gap-1">
      {days.map((day) => (
        <span
          key={day}
          className={`rounded px-1 text-xs ${seated.includes(day as DayOfWeek) ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-800'}`}
        >
          {day}
        </span>
      ))}
    </span>
  );
}

function StatusCell({ row, today }: { row: WaitlistRow; today: string }) {
  return (
    <div className="flex flex-col items-start gap-1">
      <StatusBadge status={row.status} />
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
  const stop = (run: () => void) => (event: React.MouseEvent) => {
    event.stopPropagation();
    run();
  };
  return (
    <div className="flex gap-1">
      {row.status === 'waiting' && (
        <button
          type="button"
          onClick={stop(() => actions.offer(row))}
          className={`${button} bg-[var(--navy-50)] text-[var(--navy-ink)] hover:bg-[var(--navy-100)]`}
        >
          Offer
        </button>
      )}
      {OPEN.includes(row.status) && (row.school_id || row.prospect_id) && (
        // An older entry with only a typed school is linked to a school (edit) before enrolling.
        <button
          type="button"
          onClick={stop(() => actions.enroll(row))}
          className={`${button} bg-green-50 text-green-700 hover:bg-green-100`}
        >
          Enroll
        </button>
      )}
      {OPEN.includes(row.status) && (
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
  const prospectName = new Map(data.prospects.map((p) => [p.id, p.name]));
  return [
    { key: 'child_name', label: 'Child', sortable: true, render: (r) => <ChildCell row={r} /> },
    {
      key: 'school_name',
      label: 'School',
      render: (r) =>
        (r.school_id && data.schoolNames[r.school_id]) ||
        (r.prospect_id && `${prospectName.get(r.prospect_id) ?? 'School'} (not served yet)`) ||
        (r.school_name ? `${r.school_name} (link a school)` : '-'),
    },
    { key: 'parent_name', label: 'Parent', render: (r) => r.parent_name || '-' },
    {
      key: 'intended_days',
      label: 'Days',
      render: (r) => <DaysCell row={r} seated={data.plan.seatedDays[r.id] ?? []} />,
    },
    {
      key: 'waitlisted_on',
      label: 'Added',
      sortable: true,
      render: (r) =>
        r.place ? `${shortDate(r.waitlisted_on)} · #${r.place}` : shortDate(r.waitlisted_on),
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
