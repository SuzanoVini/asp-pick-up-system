'use client';

import { CheckCircle, ListPlus, Pencil, Plus, XCircle } from 'lucide-react';
import { useState } from 'react';
import { updateEnrollmentAction } from '@/asp/_actions/enrollments';
import { ChangeRequest } from '@/asp/_components/enrollments/ChangeRequest';
import { ConfirmDialog } from '@/asp/_components/ui/ConfirmDialog';
import { type Column, DataTable } from '@/asp/_components/ui/DataTable';
import { FilterTabs } from '@/asp/_components/ui/FilterTabs';
import { StatusBadge } from '@/asp/_components/ui/StatusBadge';
import { ANSWERS } from '@/asp/_lib/utils/child-state';
import { EnrollmentForm } from './EnrollmentForm';
import { describeWeek } from './EnrollmentForm/WeekSchedule';
import type { ListedEnrollment } from './page-data';

type Enrollment = ListedEnrollment;

interface Props {
  enrollments: Enrollment[];
  students: { id: string; name: string }[];
  schools: { id: string; name: string }[];
  newDates: { start_date: string; end_date: string };
  today: string;
  isPast: boolean;
}

interface RowActionsProps {
  enrollment: Enrollment;
  onComing: () => void;
  onEdit: () => void;
  onAsk: () => void;
  onCancel: () => void;
}

function RowActions({ enrollment, onComing, onEdit, onAsk, onCancel }: RowActionsProps) {
  const button = 'rounded p-1 text-gray-400 hover:text-gray-600';
  if (enrollment.status === 'cancelled') {
    return null;
  }
  return (
    <div className="flex gap-2">
      {enrollment.status === 'pending' && (
        <button
          type="button"
          onClick={onComing}
          className="rounded p-1 text-green-500 hover:text-green-700"
          title="Coming"
        >
          <CheckCircle size={16} />
        </button>
      )}
      <button type="button" onClick={onEdit} className={button} aria-label="Edit">
        <Pencil size={16} />
      </button>
      <button
        type="button"
        onClick={onAsk}
        className={button}
        title="Asks for more days or another school"
      >
        <ListPlus size={16} />
      </button>
      <button
        type="button"
        onClick={onCancel}
        className="rounded p-1 text-gray-400 hover:text-red-600"
        title="Cancel enrollment"
      >
        <XCircle size={16} />
      </button>
    </div>
  );
}

export function EnrollmentList({ enrollments, isPast, ...formProps }: Props) {
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Enrollment | null>(null);
  const [asking, setAsking] = useState<Enrollment | null>(null);
  const [cancelling, setCancelling] = useState<Enrollment | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'active' | 'cancelled'>(
    'all'
  );

  const filtered =
    statusFilter === 'all' ? enrollments : enrollments.filter((e) => e.status === statusFilter);

  const handleCancel = async () => {
    if (!cancelling) {
      return;
    }
    await updateEnrollmentAction(cancelling.id, { status: 'cancelled' });
    setCancelling(null);
  };

  const handleActivate = async (id: string) => {
    await updateEnrollmentAction(id, { status: 'active' });
  };

  const columns: Column<Enrollment>[] = [
    {
      key: 'name',
      label: 'Student',
      sortable: true,
    },
    {
      key: 'contract_days',
      label: 'Days',
      render: (r) => describeWeek(r),
    },
    { key: 'start_date', label: 'Start', sortable: true },
    { key: 'end_date', label: 'End', sortable: true },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      render: (r) => <StatusBadge status={r.status} labels={ANSWERS} />,
    },
    {
      key: 'actions',
      label: '',
      render: (r) =>
        isPast ? null : (
          <RowActions
            enrollment={r}
            onComing={() => void handleActivate(r.id)}
            onEdit={() => {
              setEditing(r);
              setShowForm(true);
            }}
            onAsk={() => setAsking(r)}
            onCancel={() => setCancelling(r)}
          />
        ),
    },
  ];

  if (showForm) {
    return (
      <EnrollmentForm
        enrollment={editing ?? undefined}
        {...formProps}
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
            options={['all', 'active', 'pending', 'cancelled']}
            labels={ANSWERS}
            value={statusFilter}
            onChange={setStatusFilter}
          />
        </div>
        {!isPast && (
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setShowForm(true);
            }}
            className="inline-flex items-center gap-2 rounded-md bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
          >
            <Plus size={16} /> Add Enrollment
          </button>
        )}
      </div>
      <DataTable
        data={filtered as (Enrollment & Record<string, unknown>)[]}
        columns={columns as Column<Enrollment & Record<string, unknown>>[]}
        searchable
        searchKeys={['name']}
      />
      {asking && (
        <ChangeRequest
          child={{ ...asking, days: asking.contract_days }}
          schools={formProps.schools}
          coming={false}
          onClose={() => setAsking(null)}
        />
      )}
      <ConfirmDialog
        open={!!cancelling}
        title="Cancel Enrollment"
        message="This removes the whole period, as if the child never came. For a child who is leaving, edit the enrollment and set its last day instead."
        confirmLabel="Cancel Enrollment"
        destructive
        onConfirm={handleCancel}
        onCancel={() => setCancelling(null)}
      />
    </div>
  );
}
