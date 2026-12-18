'use client';

import { format, parseISO } from 'date-fns';
import { useState } from 'react';
import { PaginationBar, usePage } from '@/asp/_components/ui/PaginationBar';
import { ATTENDANCE_LABELS, attendanceColors } from '@/asp/_components/ui/StatusBadge';
import { AbsenceButton } from '@/asp/kids-and-schools/page/AbsenceButton';

interface AttendanceGridProps {
  /** Monday to Friday. */
  days: string[];
  /** The day shown on the dashboard, highlighted and the one the Absent button marks. */
  date: string;
  /** canBeAbsent: scheduled that day (P or D) and not already absent. */
  kids: {
    id: string;
    name: string;
    school: string;
    statuses: string[];
    canBeAbsent: boolean;
    /** The rules on this child this week, in plain words. */
    notes: string[];
  }[];
  siblings: Record<string, { id: string; name: string }[]>;
}

/** The sheet's grid: each child, their school, and the week's letters in the sheet's colours. */
export function AttendanceGrid({ days, date, kids, siblings }: AttendanceGridProps) {
  const today = days.indexOf(date);
  const [sortBy, setSortBy] = useState<'name' | 'school'>('name');
  const sorted = kids.toSorted(
    (a, b) =>
      (sortBy === 'school' ? a.school.localeCompare(b.school) : 0) || a.name.localeCompare(b.name)
  );
  const { rows, bar } = usePage(sorted);
  return (
    <section className="mt-8">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 id="attendance-heading">Attendance</h2>
          <p className="text-sm text-[var(--muted)]">
            {kids.length} {kids.length === 1 ? 'child' : 'children'}, week of{' '}
            {format(parseISO(days[0] ?? date), 'MMMM d')}
            {today === -1 && `. ${format(parseISO(date), 'EEEE')} has no pick-ups.`}
          </p>
        </div>
        <div className="flex gap-2">
          {(['name', 'school'] as const).map((by) => (
            <button
              key={by}
              type="button"
              aria-pressed={sortBy === by}
              onClick={() => {
                setSortBy(by);
                bar.onPage(1);
              }}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                sortBy === by
                  ? 'bg-[var(--color-primary)] text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              By {by}
            </button>
          ))}
        </div>
        <p className="flex w-full flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--muted)]">
          {Object.entries(ATTENDANCE_LABELS).map(([letter, label]) => (
            <span key={letter} className="flex items-center gap-1">
              <span
                className={`inline-block h-3 w-3 rounded-sm ${attendanceColors[letter]?.bg ?? ''}`}
              />
              {letter} {label}
            </span>
          ))}
        </p>
      </div>
      {kids.length === 0 ? (
        <p className="card p-4 text-sm text-[var(--muted)]">No enrolled children yet.</p>
      ) : (
        <div className="card relative overflow-x-auto">
          <table aria-labelledby="attendance-heading" className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--rule)] text-left text-xs text-[var(--muted)]">
                <th scope="col" className="sticky left-0 bg-white px-3 py-2 font-medium">
                  Child
                </th>
                <th scope="col" className="hidden px-3 py-2 font-medium sm:table-cell">
                  School
                </th>
                {days.map((day, index) => (
                  <th
                    key={day}
                    scope="col"
                    aria-current={index === today ? 'date' : undefined}
                    className={`w-12 whitespace-nowrap px-1 py-2 text-center font-medium ${index === today ? 'text-[var(--text)]' : ''}`}
                  >
                    {format(parseISO(day), 'EEE d')}
                  </th>
                ))}
                <th scope="col" className="w-full px-3 py-2 font-medium">
                  Rules
                </th>
                <th className="px-3 py-2">
                  <span className="sr-only">Mark absent</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((kid) => {
                return (
                  <tr key={kid.id} className="border-b border-[var(--rule)] last:border-0">
                    <th
                      scope="row"
                      className="sticky left-0 bg-white px-3 py-1.5 text-left font-normal [tr:hover>&]:bg-[var(--raised)]"
                    >
                      <span className="block whitespace-nowrap text-sm font-medium normal-case tracking-normal text-[var(--text)]">
                        {kid.name}
                      </span>
                      <span className="block whitespace-nowrap text-xs text-[var(--muted)] sm:hidden">
                        {kid.school}
                      </span>
                    </th>
                    <td className="hidden whitespace-nowrap px-3 py-1.5 text-[var(--muted)] sm:table-cell">
                      {kid.school}
                    </td>
                    {kid.statuses.map((letter, index) => {
                      const colors = attendanceColors[letter];
                      return (
                        <td key={days[index]} className="px-1 py-1 text-center">
                          <span
                            aria-hidden="true"
                            title={ATTENDANCE_LABELS[letter] ?? letter}
                            className={`inline-flex h-7 w-10 items-center justify-center rounded text-xs font-semibold ${colors?.bg ?? 'bg-gray-100'} ${colors?.text ?? ''} ${index === today ? 'ring-2 ring-[var(--navy)] ring-offset-1' : ''}`}
                          >
                            {letter}
                          </span>
                          <span className="sr-only">{ATTENDANCE_LABELS[letter] ?? letter}</span>
                        </td>
                      );
                    })}
                    <td className="min-w-48 px-3 py-1.5 text-xs text-[var(--muted)]">
                      {kid.notes.map((note) => (
                        <span key={note} className="block">
                          {note}
                        </span>
                      ))}
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      {kid.canBeAbsent && (
                        <AbsenceButton
                          date={date}
                          student={{ id: kid.id, name: kid.name }}
                          siblings={siblings[kid.id] ?? []}
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <PaginationBar {...bar} />
    </section>
  );
}
