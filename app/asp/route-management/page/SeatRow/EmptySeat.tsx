'use client';

import { useState } from 'react';
import type { SeatRowProps } from '../SeatRow';
import { filterByName } from '../search-filter';

/** Type a name to seat someone. */
export function EmptySeat({ seat, isEditable, students, onSeat }: SeatRowProps) {
  const [query, setQuery] = useState('');
  if (!isEditable) {
    return <span className="flex-1 text-[var(--color-muted)]">-</span>;
  }
  const matches = query.trim() ? filterByName(students, query) : [];
  const choose = (studentId: string) => {
    setQuery('');
    onSeat({ kind: 'unrouted', studentId });
  };

  return (
    <>
      <input
        aria-label={`Seat ${seat.seatNumber}`}
        value={query}
        className="flex-1 border-none bg-transparent text-xs outline-none"
        placeholder="Drop, click, or type to assign…"
        // Clicking in to type must not seat a child waiting for a seat.
        onClick={(event) => event.stopPropagation()}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          event.stopPropagation();
          const [first] = matches;
          if (event.key === 'Enter' && first) {
            choose(first.id);
          }
        }}
      />
      {matches.length > 0 && (
        <ul className="absolute top-full left-0 z-10 mt-1 rounded border bg-white shadow">
          {matches.map((student) => (
            <li key={student.id}>
              <button
                type="button"
                className="w-full px-2 py-1 text-left hover:bg-gray-50"
                onClick={(event) => {
                  event.stopPropagation();
                  choose(student.id);
                }}
              >
                {student.name} - {student.schoolName}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
