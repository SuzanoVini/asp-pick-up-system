'use client';

import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { deleteSchoolAction } from '@/asp/_actions/schools';
import { ConfirmDialog } from '@/asp/_components/ui/ConfirmDialog';
import { type Column, DataTable } from '@/asp/_components/ui/DataTable';
import { StatusBadge } from '@/asp/_components/ui/StatusBadge';
import type { ListedSchool } from './page-data';
import { SchoolForm } from './SchoolForm';

type School = ListedSchool;

interface SchoolListProps {
  schools: School[];
  yearId: string | undefined;
  readOnly: boolean;
  defaultTimes: { standard_dismissal_time: string; early_dismissal_time: string };
}

export function SchoolList({ schools, yearId, readOnly, defaultTimes }: SchoolListProps) {
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<School | null>(null);
  const [deleting, setDeleting] = useState<School | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const filtered = filter === 'all' ? schools : schools.filter((s) => s.status === filter);

  const handleDelete = async () => {
    if (!deleting) {
      return;
    }
    setDeleteError(null);
    const result = await deleteSchoolAction(deleting.id);

    if (result?.error) {
      setDeleteError(result.error);
      setDeleting(null);
      return;
    }

    setDeleting(null);
  };

  const columns: Column<School>[] = [
    { key: 'name', label: 'Name', sortable: true },
    { key: 'address', label: 'Address', sortable: false, render: (r) => r.address || '-' },
    {
      key: 'standard_dismissal_time',
      label: 'Dismissal',
      sortable: false,
      render: (r) => (
        <>
          {r.standard_dismissal_time?.slice(0, 5) ?? '-'}
          {!r.confirmed && (
            <span className="ml-2 text-xs text-[var(--muted)]">not confirmed yet</span>
          )}
        </>
      ),
    },
    {
      key: 'early_dismissal_time',
      label: 'Early Dismissal',
      sortable: false,
      render: (r) => r.early_dismissal_time?.slice(0, 5) ?? '-',
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'actions',
      label: '',
      render: (r) =>
        readOnly ? null : (
          <div className="flex gap-2">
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
                setDeleteError(null);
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
      <SchoolForm
        school={editing ?? undefined}
        yearId={yearId}
        defaultTimes={defaultTimes}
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
          {(['all', 'active', 'inactive'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                filter === f
                  ? 'bg-[var(--color-primary)] text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              {f === 'all' ? 'All' : f.charAt(0).toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setShowForm(true);
          }}
          className="inline-flex items-center gap-2 rounded-md bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
        >
          <Plus size={16} />
          Add School
        </button>
      </div>
      <DataTable
        data={filtered as (School & Record<string, unknown>)[]}
        columns={columns as Column<School & Record<string, unknown>>[]}
        searchable
        searchKeys={['name', 'address']}
      />
      {deleteError && (
        <div className="mt-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {deleteError}
        </div>
      )}
      <ConfirmDialog
        open={!!deleting}
        title="Delete School"
        message={`Are you sure you want to delete "${deleting?.name}"? This action cannot be undone.`}
        confirmLabel="Delete"
        destructive
        typeToConfirm="DELETE"
        onConfirm={handleDelete}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
