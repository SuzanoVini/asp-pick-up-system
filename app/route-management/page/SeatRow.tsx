'use client';

import { type DragEvent, type KeyboardEvent, useState } from 'react';
import type { AssignmentSource } from './assignment-resolver';
import { EmptySeat, SeatSearchResults } from './SeatRow/EmptySeat';
import { SeatOccupant } from './SeatRow/SeatOccupant';
import { StaffSeat } from './SeatRow/StaffSeat';
import type { SeatRow as SeatRowData, StudentSeatRow } from './seat-template';

function readDraggedStudentSource(event: DragEvent): AssignmentSource | undefined {
  const raw = event.dataTransfer.getData('application/json');
  if (!raw) {
    return undefined;
  }
  try {
    return JSON.parse(raw) as AssignmentSource;
  } catch {
    return undefined;
  }
}

export interface SeatRowProps {
  row: SeatRowData;
  routeId: string;
  editable: boolean;
  armed: boolean;
  onAssign: (seatNumber: number, source?: AssignmentSource) => void;
  onAssignStaff?: ((staffId: string) => void) | undefined;
  searchResults?: { id: string; name: string; subtitle?: string }[];
  onSearch?: (query: string) => void;
  onSelectSearchResult?: ((id: string) => void) | undefined;
  onMoveUp?: (() => void) | undefined;
  onMoveDown?: (() => void) | undefined;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
}

/** Drop and drag-over handlers, present only while the seat can be edited. */
function useSeatDrop({ editable, onAssign }: SeatRowProps, seatNumber: number) {
  const [dragOver, setDragOver] = useState(false);
  if (!editable) {
    return { dragOver, handlers: {} };
  }
  return {
    dragOver,
    handlers: {
      onDragOver: (event: DragEvent) => {
        event.preventDefault();
        setDragOver(true);
      },
      onDragLeave: () => setDragOver(false),
      onDrop: (event: DragEvent) => {
        event.preventDefault();
        setDragOver(false);
        onAssign(seatNumber, readDraggedStudentSource(event));
      },
    },
  };
}

/** Makes the row a button while the board has a student armed for seating. */
function clickHandlers({ editable, armed, onAssign }: SeatRowProps, seatNumber: number) {
  if (!editable || !armed) {
    return {};
  }
  return {
    role: 'button',
    tabIndex: 0,
    onClick: () => onAssign(seatNumber),
    onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onAssign(seatNumber);
      }
    },
  };
}

function StudentSeat({ row, ...props }: SeatRowProps & { row: StudentSeatRow }) {
  const { editable, routeId, searchResults = [] } = props;
  const { seatNumber, stopId } = row;
  const drop = useSeatDrop({ row, ...props }, seatNumber);
  const showResults = stopId === null && searchResults.length > 0;

  return (
    <div
      data-seat-number={seatNumber}
      data-seat-kind="student"
      // `relative` anchors the type-ahead result list below.
      className={`relative flex items-center gap-2 rounded px-2 py-1.5 text-xs ${
        drop.dragOver ? 'ring-2 ring-[var(--color-primary)]' : ''
      }`}
      {...drop.handlers}
      {...clickHandlers({ row, ...props }, seatNumber)}
    >
      <span className="w-5 text-center font-semibold">{seatNumber}</span>
      {stopId === null ? (
        <EmptySeat editable={editable} onSearch={props.onSearch} />
      ) : (
        <SeatOccupant
          row={row}
          stopId={stopId}
          routeId={routeId}
          editable={editable}
          onMoveUp={props.onMoveUp}
          onMoveDown={props.onMoveDown}
          canMoveUp={props.canMoveUp ?? true}
          canMoveDown={props.canMoveDown ?? true}
        />
      )}
      {showResults && (
        <SeatSearchResults results={searchResults} onSelect={props.onSelectSearchResult} />
      )}
    </div>
  );
}

/**
 * One row of a lane's fixed seat template. The same row is simultaneously a
 * drop target, a click target (when the board has a source armed), and a
 * type-ahead field, so all three input modes stay live at once. It never calls
 * server actions itself — it reports the targeted seat and lets the board
 * resolve what that means.
 */
export function SeatRow({ row, ...props }: SeatRowProps) {
  if (row.kind === 'student') {
    return <StudentSeat {...props} row={row} />;
  }
  return (
    <StaffSeat
      role={row.kind}
      staffName={row.occupantStaffName}
      editable={props.editable}
      onAssignStaff={props.onAssignStaff}
    />
  );
}
