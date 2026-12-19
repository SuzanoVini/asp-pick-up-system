'use client';

import { CalendarOff, ChevronDown, Users, UserX } from 'lucide-react';
import { useState } from 'react';
import type { DailyStudent } from './categorize';
import { SchoolGroup } from './SchoolGroup';
import type { RowOptions } from './StudentRow';

interface KidsAndSchoolsViewProps {
  options: RowOptions;
  present: DailyStudent[];
  dropOff: DailyStudent[];
  absent: DailyStudent[];
  notScheduled: DailyStudent[];
}

function groupBySchool(students: DailyStudent[]): Record<string, DailyStudent[]> {
  const groups: Record<string, DailyStudent[]> = {};
  for (const s of students) {
    if (!groups[s.schoolName]) {
      groups[s.schoolName] = [];
    }
    groups[s.schoolName]?.push(s);
  }
  return groups;
}

function sortStudents(students: DailyStudent[], by: 'name' | 'school'): DailyStudent[] {
  return [...students].sort((a, b) =>
    by === 'name'
      ? a.studentName.localeCompare(b.studentName)
      : a.schoolName.localeCompare(b.schoolName) || a.studentName.localeCompare(b.studentName)
  );
}

export function KidsAndSchoolsView({
  options,
  present,
  dropOff,
  absent,
  notScheduled,
}: KidsAndSchoolsViewProps) {
  const [sortBy, setSortBy] = useState<'school' | 'name'>('school');

  const unrouted = present.filter((s) => !s.isOnRoute);
  const sections = [
    { title: 'Picked up', icon: Users, color: 'text-[#70ad47]', students: present },
    { title: 'Drop-off only', icon: Users, color: 'text-[#a5a5a5]', students: dropOff },
    { title: 'Absent', icon: UserX, color: 'text-[#dc2626]', students: absent },
    {
      title: 'Non-attending day',
      icon: CalendarOff,
      color: 'text-[#4472c4]',
      students: notScheduled,
    },
  ];

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <div className="flex gap-4 text-sm text-gray-600">
          <span>Picked up: {present.length}</span>
          <span>Drop-off only: {dropOff.length}</span>
          <span>Absent: {absent.length}</span>
          <span>Non-attending day: {notScheduled.length}</span>
          {unrouted.length > 0 && (
            <span className="font-medium text-red-600">To seat: {unrouted.length}</span>
          )}
        </div>
        <div className="flex gap-2">
          {(['school', 'name'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSortBy(s)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                sortBy === s
                  ? 'bg-[var(--color-primary)] text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              By {s}
            </button>
          ))}
        </div>
      </div>

      {sections.map(
        ({ title, icon: Icon, color, students }) =>
          students.length > 0 && (
            // ponytail: native <details> collapses each section; open again on every visit.
            <details key={title} open className="group mb-6">
              <summary className="mb-3 flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
                <ChevronDown
                  size={16}
                  className="-rotate-90 text-gray-500 transition-transform group-open:rotate-0"
                />
                <Icon size={18} className={color} />
                <h2>
                  {title} ({students.length})
                </h2>
              </summary>
              <div className="space-y-3">
                {Object.entries(groupBySchool(sortStudents(students, sortBy)))
                  .sort(([a], [b]) => a.localeCompare(b))
                  .map(([schoolName, group]) => (
                    <SchoolGroup
                      key={schoolName}
                      schoolName={schoolName}
                      students={group}
                      options={options}
                    />
                  ))}
              </div>
            </details>
          )
      )}

      {present.length === 0 &&
        dropOff.length === 0 &&
        absent.length === 0 &&
        notScheduled.length === 0 && (
          <p className="py-8 text-center text-sm text-gray-500">No students found for this date.</p>
        )}
    </div>
  );
}
