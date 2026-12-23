'use client';

import { differenceInYears } from 'date-fns';
import { Eye, Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { type Column, DataTable } from '@/asp/_components/ui/DataTable';
import { FilterTabs } from '@/asp/_components/ui/FilterTabs';
import { StatusBadge } from '@/asp/_components/ui/StatusBadge';
import { AddChildForm, type NewChildDefaults } from './AddChildForm';
import { DeleteStudentButton } from './DeleteStudentButton';
import { StudentDetail } from './StudentDetail';
import { StudentForm } from './StudentForm';

interface School {
  id: string;
  name: string;
}

interface Student {
  id: string;
  name: string;
  school_id: string | null;
  date_of_birth: string | null;
  home_address: string | null;
  uses_home_drop_off: boolean;
  dismissal_time: string | null;
  early_dismissal_time: string | null;
  first_pickup_date: string | null;
  status: string;
  member_id: string | null;
  comments_pickup: string | null;
  comments_dropoff: string | null;
}

interface Props {
  boosterAge: number;
  newChild: NewChildDefaults;
  students: Student[];
  schools: School[];
  members: { id: string; name: string }[];
  openChild?: string | undefined;
  guardiansByStudent: Record<
    string,
    { id: string; name: string; phone: string | null; email: string | null; is_primary: boolean }[]
  >;
  enrollmentsByStudent: Record<
    string,
    {
      id: string;
      start_date: string;
      end_date: string | null;
      contract_days: string[];
      drop_off_days: string[];
      status: string;
    }[]
  >;
}

type StatusFilter = 'all' | 'active' | 'pending' | 'former';

function AgeCell({ dateOfBirth, boosterAge }: { dateOfBirth: string | null; boosterAge: number }) {
  if (!dateOfBirth) {
    return '-';
  }
  const age = differenceInYears(new Date(), new Date(dateOfBirth));
  return (
    <span>
      {age}
      {age < boosterAge && (
        <span className="ml-1 inline-flex items-center rounded-full bg-orange-100 px-1.5 py-0.5 text-xs text-orange-800">
          B
        </span>
      )}
    </span>
  );
}

export function StudentList({
  students,
  schools,
  members,
  openChild,
  guardiansByStudent,
  enrollmentsByStudent,
  boosterAge,
  newChild,
}: Props) {
  const [editing, setEditing] = useState<Student | null>(
    students.find((student) => student.id === openChild) ?? null
  );
  const [showForm, setShowForm] = useState(editing !== null);
  const [viewing, setViewing] = useState<Student | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [schoolFilter, setSchoolFilter] = useState<string>('all');

  const schoolMap = new Map(schools.map((s) => [s.id, s.name]));

  const filtered = students.filter(
    (s) =>
      (statusFilter === 'all' || s.status === statusFilter) &&
      (schoolFilter === 'all' || s.school_id === schoolFilter)
  );

  const columns: Column<Student>[] = [
    { key: 'name', label: 'Name', sortable: true },
    {
      key: 'school_id',
      label: 'School',
      sortable: true,
      render: (r) => (r.school_id ? (schoolMap.get(r.school_id) ?? '-') : '-'),
    },
    {
      key: 'date_of_birth',
      label: 'Age',
      render: (r) => <AgeCell dateOfBirth={r.date_of_birth} boosterAge={boosterAge} />,
    },
    {
      key: 'uses_home_drop_off',
      label: 'Home drop-off',
      render: (r) => (r.uses_home_drop_off ? 'Yes' : ''),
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
      render: (r) => (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setViewing(r);
            }}
            className="rounded p-1 text-gray-400 hover:text-gray-600"
            aria-label="View details"
          >
            <Eye size={16} />
          </button>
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
          <DeleteStudentButton student={r} />
        </div>
      ),
    },
  ];

  if (viewing) {
    return (
      <StudentDetail
        student={viewing}
        school={viewing.school_id ? { name: schoolMap.get(viewing.school_id) ?? '' } : null}
        guardians={guardiansByStudent[viewing.id] ?? []}
        boosterAge={boosterAge}
        enrollments={enrollmentsByStudent[viewing.id] ?? []}
        onBack={() => setViewing(null)}
      />
    );
  }

  if (showForm && !editing) {
    return (
      <AddChildForm schools={schools} defaults={newChild} onClose={() => setShowForm(false)} />
    );
  }

  if (showForm) {
    return (
      <StudentForm
        student={editing ?? undefined}
        schools={schools}
        members={members}
        onClose={() => {
          setShowForm(false);
          setEditing(null);
        }}
      />
    );
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <FilterTabs
            options={['active', 'pending', 'former', 'all']}
            value={statusFilter}
            onChange={setStatusFilter}
          />
          <select
            value={schoolFilter}
            onChange={(e) => setSchoolFilter(e.target.value)}
            className="rounded-md border border-gray-300 px-3 py-1.5 text-sm"
          >
            <option value="all">All Schools</option>
            {schools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={() => setShowForm(true)}
          className="inline-flex items-center gap-2 rounded-md bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
        >
          <Plus size={16} />
          Add child
        </button>
      </div>
      <DataTable
        data={filtered as (Student & Record<string, unknown>)[]}
        columns={columns as Column<Student & Record<string, unknown>>[]}
        searchable
        searchKeys={['name']}
      />
    </div>
  );
}
