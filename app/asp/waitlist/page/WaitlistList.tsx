'use client';

import { Plus } from 'lucide-react';
import { useState } from 'react';
import {
  declineWaitlistAction,
  deleteWaitlistAction,
  enrollFromWaitlistAction,
  offerWaitlistAction,
} from '@/asp/_actions/waitlist';
import { ConfirmDialog } from '@/asp/_components/ui/ConfirmDialog';
import { type Column, DataTable } from '@/asp/_components/ui/DataTable';
import { FilterTabs } from '@/asp/_components/ui/FilterTabs';
import { AddChildForm } from '@/asp/students/page/AddChildForm';
import type { WaitlistData, WaitlistRow } from './page-data';
import { SchoolsPlanView } from './SchoolsPlanView';
import { waitlistColumns } from './WaitlistColumns';
import { WaitlistForm } from './WaitlistForm';

type Row = WaitlistRow & Record<string, unknown>;
type Mode =
  | { kind: 'list' }
  | { kind: 'edit'; entry?: WaitlistRow }
  | { kind: 'enroll'; entry: WaitlistRow };

const FILTERS = ['all', 'waiting', 'offered', 'enrolled', 'declined'] as const;

/** What the Add child form starts with when a family is enrolled from the list. */
function childFromEntry(entry: WaitlistRow, data: WaitlistData) {
  // Any school the entry points at is offered, switched-off ones too (enrolling switches it on).
  const active = Boolean(entry.school_id && data.schoolNames[entry.school_id]);
  return {
    name: entry.child_name,
    date_of_birth: entry.date_of_birth ?? '',
    school_id: active ? (entry.school_id ?? '') : '',
    contract_days: entry.intended_days?.length ? entry.intended_days : data.newChild.contract_days,
    parent1_name: entry.parent_name ?? '',
    parent1_email: entry.parent_email ?? '',
    parent1_phone: entry.parent_phone ?? '',
  };
}

export function WaitlistList(data: WaitlistData) {
  const [mode, setMode] = useState<Mode>({ kind: 'list' });
  const [deleting, setDeleting] = useState<WaitlistRow | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('all');
  const [error, setError] = useState('');
  const [bySchool, setBySchool] = useState(false);
  const close = () => setMode({ kind: 'list' });

  const run = async (action: Promise<{ error?: { _form?: string[] } }>) =>
    setError((await action).error?._form?.[0] ?? '');
  const columns = waitlistColumns(data, {
    offer: (row) => void run(offerWaitlistAction(row.id)),
    decline: (row) => void run(declineWaitlistAction(row.id)),
    enroll: (entry) => setMode({ kind: 'enroll', entry }),
    edit: (entry) => setMode({ kind: 'edit', entry }),
    remove: setDeleting,
  });

  if (mode.kind === 'edit') {
    return (
      <WaitlistForm
        entry={mode.entry}
        schools={data.schools}
        prospects={data.prospects}
        known={Object.entries(data.schoolNames).map(([id, name]) => ({ id, name }))}
        onClose={close}
      />
    );
  }
  if (mode.kind === 'enroll') {
    const { entry } = mode;
    return (
      <AddChildForm
        // Every school, switched-off ones too: enrolling switches a picked one back on.
        schools={Object.entries(data.schoolNames).map(([id, name]) => ({ id, name }))}
        defaults={data.newChild}
        onClose={close}
        fromWaitlist={{
          values: childFromEntry(entry, data),
          newSchool: entry.prospect_id
            ? (data.prospects.find((p) => p.id === entry.prospect_id)?.name ?? null)
            : null,
          save: (input) => enrollFromWaitlistAction(entry.id, input, entry.stored),
        }}
      />
    );
  }

  const shown = filter === 'all' ? data.entries : data.entries.filter((e) => e.status === filter);
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <div className="flex gap-2">
          {!bySchool && <FilterTabs options={FILTERS} value={filter} onChange={setFilter} />}
        </div>
        <button
          type="button"
          onClick={() => setMode({ kind: 'edit' })}
          className="inline-flex items-center gap-2 rounded-md bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
        >
          <Plus size={16} /> Add to Waitlist
        </button>
      </div>
      <fieldset className="mb-3 flex gap-2">
        <legend className="sr-only">View</legend>
        {(['Families', 'By school'] as const).map((view) => (
          <button
            key={view}
            type="button"
            aria-pressed={bySchool === (view === 'By school')}
            onClick={() => setBySchool(view === 'By school')}
            className={`rounded-md px-3 py-1.5 text-sm font-medium ${
              bySchool === (view === 'By school')
                ? 'bg-[var(--color-primary)] text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            {view}
          </button>
        ))}
      </fieldset>
      {error && <p className="mb-3 text-sm text-red-700">{error}</p>}
      {bySchool ? (
        <SchoolsPlanView data={data} />
      ) : (
        <DataTable
          data={shown as Row[]}
          columns={columns as Column<Row>[]}
          searchable
          searchKeys={['child_name', 'parent_name']}
        />
      )}
      <ConfirmDialog
        open={!!deleting}
        title="Delete Waitlist Entry"
        message={`Remove "${deleting?.child_name}" from the waitlist?`}
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          if (deleting) {
            await deleteWaitlistAction(deleting.id);
          }
          setDeleting(null);
        }}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
