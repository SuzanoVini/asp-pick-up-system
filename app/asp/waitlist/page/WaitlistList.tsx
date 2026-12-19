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
import { FreeSeats, waitlistColumns } from './WaitlistColumns';
import { WaitlistForm } from './WaitlistForm';

type Row = WaitlistRow & Record<string, unknown>;
type Mode =
  | { kind: 'list' }
  | { kind: 'edit'; entry?: WaitlistRow }
  | { kind: 'enroll'; entry: WaitlistRow };

const FILTERS = ['all', 'waiting', 'offered', 'enrolled', 'declined'] as const;

/** What the Add child form starts with when a family is enrolled from the list. */
function childFromEntry(entry: WaitlistRow, data: WaitlistData) {
  // A school switched off since is not offered; the owner picks one.
  const active = data.schools.some((school) => school.id === entry.school_id);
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
    return <WaitlistForm entry={mode.entry} schools={data.schools} onClose={close} />;
  }
  if (mode.kind === 'enroll') {
    const { entry } = mode;
    return (
      <AddChildForm
        schools={data.schools}
        defaults={data.newChild}
        onClose={close}
        fromWaitlist={{
          values: childFromEntry(entry, data),
          newSchool: entry.school_id ? null : entry.school_name,
          save: (input) => enrollFromWaitlistAction(entry.id, input),
        }}
      />
    );
  }

  const shown = filter === 'all' ? data.entries : data.entries.filter((e) => e.status === filter);
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <div className="flex gap-2">
          <FilterTabs options={FILTERS} value={filter} onChange={setFilter} />
        </div>
        <button
          type="button"
          onClick={() => setMode({ kind: 'edit' })}
          className="inline-flex items-center gap-2 rounded-md bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
        >
          <Plus size={16} /> Add to Waitlist
        </button>
      </div>
      <FreeSeats free={data.free} />
      {error && <p className="mb-3 text-sm text-red-700">{error}</p>}
      <DataTable
        data={shown as Row[]}
        columns={columns as Column<Row>[]}
        searchable
        searchKeys={['child_name', 'parent_name']}
      />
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
