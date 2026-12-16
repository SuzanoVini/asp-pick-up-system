'use client';

import { type DragEvent, type KeyboardEvent, useState } from 'react';
import type { UnroutedStudent } from '@/asp/_lib/routes/management';
import type { StaffOnDate } from '@/asp/_lib/routes/management-types';
import type { Seat } from '@/asp/_lib/routes/seat-template';
import type { AssignmentSource } from './assignment-resolver';
import { EmptySeat } from './SeatRow/EmptySeat';
import { SeatOccupant } from './SeatRow/SeatOccupant';
import type { RunEdit } from './useEdit';

export interface SeatRowProps {
  seat: Seat;
  routeId: string;
  isEditable: boolean;
  /** Whether a child was picked and is waiting for a seat. */
  isArmed: boolean;
  wholeSchool: boolean;
  staff: StaffOnDate[];
  students: UnroutedStudent[];
  run: RunEdit;
  /** Without a source, seats the child who was picked. */
  onSeat: (source?: AssignmentSource) => void;
}

function readDragged(event: DragEvent): AssignmentSource | undefined {
  try {
    return JSON.parse(event.dataTransfer.getData('application/json')) as AssignmentSource;
  } catch {
    return undefined;
  }
}

/** Makes the row a button while a child is waiting for a seat. */
function clickHandlers({ isEditable, isArmed, onSeat }: SeatRowProps) {
  if (!isEditable || !isArmed) {
    return {};
  }
  return {
    role: 'button',
    tabIndex: 0,
    onClick: () => onSeat(),
    onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onSeat();
      }
    },
  };
}

/** One seat: a place to drop, click or type a child into, or the child sitting there. */
export function SeatRow(props: SeatRowProps) {
  const { seat, isEditable, onSeat } = props;
  const [dragOver, setDragOver] = useState(false);
  const dropHandlers = {
    onDragOver: (event: DragEvent) => {
      event.preventDefault();
      setDragOver(true);
    },
    onDragLeave: () => setDragOver(false),
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      setDragOver(false);
      const source = readDragged(event);
      if (source) {
        onSeat(source);
      }
    },
  };

  return (
    <div
      data-seat-number={seat.seatNumber}
      className={`relative flex items-center gap-2 rounded px-2 py-1.5 text-xs ${
        dragOver ? 'ring-2 ring-[var(--color-primary)]' : ''
      } ${seat.occupant?.notComing ? 'bg-red-50 ring-1 ring-red-300' : ''}`}
      {...(isEditable ? dropHandlers : {})}
      {...clickHandlers(props)}
    >
      <span className="w-5 text-center font-semibold">{seat.seatNumber}</span>
      {seat.occupant ? (
        <SeatOccupant {...props} occupant={seat.occupant} />
      ) : (
        <EmptySeat {...props} />
      )}
    </div>
  );
}
