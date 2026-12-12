'use client';

import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { deleteWaitlistAction, updateWaitlistAction } from '@/asp/_actions/waitlist';
import { ConfirmDialog } from '@/asp/_components/ui/ConfirmDialog';
import { type Column, DataTable } from '@/asp/_components/ui/DataTable';
import { FilterTabs } from '@/asp/_components/ui/FilterTabs';
import { StatusBadge } from '@/asp/_components/ui/StatusBadge';
import { WaitlistForm } from './WaitlistForm';

interface WaitlistEntry {
  id: string;
  child_name: string;
  date_of_birth: string | null;
  school_name: string | null;
  parent_name: string | null;
  parent_email: string | null;
  parent_phone: string | null;
  intended_days: string[] | null;
  waitlisted_on: string;
  status: string;
}

const STATUS_ACTIONS = [
  {
    from: 'waiting',
    to: 'offered',
    label: 'Offer',
    color: 'bg-[var(--navy-50)] text-[var(--navy-ink)] hover:bg-[var(--navy-100)]',
  },
  {
    from: 'offered',
    to: 'enrolled',
    label: 'Enroll',
    color: 'bg-green-50 text-green-700 hover:bg-green-100',
  },
  {
    from: 'offered',
    to: 'declined',
    label: 'Decline',
    color: 'bg-gray-50 text-gray-700 hover:bg-gray-100',
  },
];

interface StatusButtonsProps {
  status: string;
  onChange: (status: string) => void;
}

function StatusButtons({ status, onChange }: StatusButtonsProps) {
  return STATUS_ACTIONS.filter((action) => action.from === status).map((action) => (
    <button
      key={action.to}
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onChange(action.to);
      }}
      className={`rounded px-2 py-1 text-xs ${action.color}`}
    >
      {action.label}
    </button>
  ));
}

export function WaitlistList({ entries }: { entries: WaitlistEntry[] }) {
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<WaitlistEntry | null>(null);
  const [deleting, setDeleting] = useState<WaitlistEntry | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const filtered =
    statusFilter === 'all' ? entries : entries.filter((e) => e.status === statusFilter);

  const handleDelete = async () => {
    if (!deleting) {
      return;
    }
    await deleteWaitlistAction(deleting.id);
    setDeleting(null);
  };

  const handleStatusChange = async (id: string, newStatus: string) => {
    await updateWaitlistAction(id, { status: newStatus });
  };

  const columns: Column<WaitlistEntry>[] = [
    { key: 'child_name', label: 'Child', sortable: true },
    { key: 'school_name', label: 'School', sortable: true, render: (r) => r.school_name || '-' },
    { key: 'parent_name', label: 'Parent', render: (r) => r.parent_name || '-' },
    {
      key: 'intended_days',
      label: 'Days',
      render: (r) => r.intended_days?.join(', ') || '-',
    },
    { key: 'waitlisted_on', label: 'Date Added', sortable: true },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'actions',
      label: '',
      render: (r) => (
        <div className="flex gap-1">
          <StatusButtons
            status={r.status}
            onChange={(status) => void handleStatusChange(r.id, status)}
          />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setEditing(r);
              setShowForm(true);
            }}
            className="rounded p-1 text-gray-400 hover:text-gray-600"
            aria-label="Edit"
          >
            <Pencil size={16} />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setDeleting(r);
            }}
            className="rounded p-1 text-gray-400 hover:text-red-600"
            aria-label="Delete"
          >
            <Trash2 size={16} />
          </button>
        </div>
      ),
    },
  ];

  if (showForm) {
    return (
      <WaitlistForm
        entry={editing ?? undefined}
        onClose={() => {
          setShowForm(false);
          setEditing(null);
        }}
      />
    );
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <div className="flex gap-2">
          <FilterTabs
            options={['all', 'waiting', 'offered', 'enrolled', 'declined']}
            value={statusFilter}
            onChange={setStatusFilter}
          />
        </div>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setShowForm(true);
          }}
          className="inline-flex items-center gap-2 rounded-md bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
        >
          <Plus size={16} /> Add to Waitlist
        </button>
      </div>
      <DataTable
        data={filtered as (WaitlistEntry & Record<string, unknown>)[]}
        columns={columns as Column<WaitlistEntry & Record<string, unknown>>[]}
        searchable
        searchKeys={['child_name', 'parent_name']}
      />
      <ConfirmDialog
        open={!!deleting}
        title="Delete Waitlist Entry"
        message={`Remove "${deleting?.child_name}" from the waitlist?`}
        confirmLabel="Delete"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
