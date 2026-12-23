'use client';

import { differenceInYears } from 'date-fns';
import { Eye, LogOut, Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { type Column, DataTable } from '@/asp/_components/ui/DataTable';
import { FilterTabs } from '@/asp/_components/ui/FilterTabs';
import { StatusBadge } from '@/asp/_components/ui/StatusBadge';
import { ANSWERS, CHILD_STATES } from '@/asp/_lib/utils/child-state';
import { AddChildForm, type NewChildDefaults } from './AddChildForm';
import { DeleteStudentButton } from './DeleteStudentButton';
import { LeavingForm } from './LeavingForm';
import type { ListedStudent } from './page-data';
import { StudentDetail } from './StudentDetail';
import { StudentForm } from './StudentForm';

interface School {
  id: string;
  name: string;
}

type Student = ListedStudent;

interface Props {
  yearId: string;
  /** The year being worked in lists everyone; another year only its own children. */
  isCurrent: boolean;
  isPast: boolean;
  nextYear: string | null;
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
      end_date: string;
      contract_days: string[];
      drop_off_days: string[];
      status: string;
    }[]
  >;
}

type StatusFilter = 'all' | 'active' | 'pending' | 'former' | 'cancelled';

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

// The tabs of the year being worked in are a child's standing now; another year's, the answers.
const CURRENT_VIEW = {
  labels: CHILD_STATES,
  start: 'active',
  tabs: ['active', 'pending', 'former', 'all'],
} as const;
const YEAR_VIEW = {
  labels: ANSWERS,
  start: 'all',
  tabs: ['all', 'active', 'pending', 'cancelled'],
} as const;

const passes = (filter: string, value: string | null) => filter === 'all' || filter === value;

function RowButtons({
  student,
  readOnly,
  onView,
  onEdit,
  onLeave,
}: {
  student: Student;
  readOnly: boolean;
  onView: () => void;
  onEdit: () => void;
  onLeave: () => void;
}) {
  const buttonClass = 'rounded p-1 text-gray-400 hover:text-gray-600';
  return (
    <div className="flex gap-2">
      <button type="button" onClick={onView} className={buttonClass} aria-label="View details">
        <Eye size={16} />
      </button>
      {!readOnly && (
        <>
          <button type="button" onClick={onEdit} className={buttonClass} aria-label="Edit">
            <Pencil size={16} />
          </button>
          {student.status === 'active' && (
            <button
              type="button"
              onClick={onLeave}
              className={buttonClass}
              title="Leaving"
              aria-label={`${student.name} is leaving`}
            >
              <LogOut size={16} />
            </button>
          )}
          <DeleteStudentButton student={student} />
        </>
      )}
    </div>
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
  yearId,
  isCurrent,
  isPast,
  nextYear,
}: Props) {
  const view: typeof CURRENT_VIEW | typeof YEAR_VIEW = isCurrent ? CURRENT_VIEW : YEAR_VIEW;
  const { labels } = view;
  const [editing, setEditing] = useState<Student | null>(
    students.find((student) => student.id === openChild) ?? null
  );
  const [showForm, setShowForm] = useState(editing !== null);
  const [leaving, setLeaving] = useState<Student | null>(null);
  const [viewing, setViewing] = useState<Student | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(view.start);
  const [schoolFilter, setSchoolFilter] = useState<string>('all');

  const schoolMap = new Map(schools.map((s) => [s.id, s.name]));

  const filtered = students.filter(
    (s) => passes(statusFilter, s.status) && passes(schoolFilter, s.school_id)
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
      render: (r) => <StatusBadge status={r.status} labels={labels} />,
    },
    {
      key: 'actions',
      label: '',
      render: (r) => (
        <RowButtons
          student={r}
          readOnly={isPast}
          onView={() => setViewing(r)}
          onLeave={() => setLeaving(r)}
          onEdit={() => {
            setEditing(r);
            setShowForm(true);
          }}
        />
      ),
    },
  ];

  if (viewing) {
    return (
      <StudentDetail
        student={viewing}
        schoolName={schoolMap.get(viewing.school_id ?? '')}
        guardians={guardiansByStudent[viewing.id] ?? []}
        boosterAge={boosterAge}
        labels={labels}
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

  if (editing) {
    return (
      <StudentForm
        student={editing}
        yearId={yearId}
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
            options={view.tabs as readonly StatusFilter[]}
            labels={labels}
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
        {!isPast && (
          <button
            type="button"
            onClick={() => setShowForm(true)}
            className="inline-flex items-center gap-2 rounded-md bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
          >
            <Plus size={16} />
            Add child
          </button>
        )}
      </div>
      <DataTable
        data={filtered as (Student & Record<string, unknown>)[]}
        columns={columns as Column<Student & Record<string, unknown>>[]}
        searchable
        searchKeys={['name']}
      />
      {leaving && (
        <LeavingForm child={leaving} nextYear={nextYear} onClose={() => setLeaving(null)} />
      )}
    </div>
  );
}
