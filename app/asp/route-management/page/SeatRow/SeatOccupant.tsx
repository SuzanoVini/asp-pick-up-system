import type { DragEvent } from 'react';
import { removeStudentStop, setResponsible, setStopOrder } from '@/asp/_actions/route-seats';
import type { Seat } from '@/asp/_lib/routes/seat-template';
import { formatTime } from '@/asp/_lib/utils/times';
import type { AssignmentSource } from '../assignment-resolver';
import { EditableText } from '../EditableText';
import type { SeatRowProps } from '../SeatRow';
import { StaffSelect } from '../StaffSelect';

interface SeatOccupantProps extends SeatRowProps {
  occupant: NonNullable<Seat['occupant']>;
}

/** Stop order, responsible person, and a button to empty the seat. */
function OccupantControls({ occupant, wholeSchool, staff, run }: SeatOccupantProps) {
  const { stopId, name } = occupant;
  return (
    <div className="flex items-center gap-1">
      <EditableText
        label={`Stop order for ${name}`}
        placeholder="Order"
        value={occupant.stopOrder}
        className="w-16"
        onSave={(order) => run(() => setStopOrder({ stopId, order, wholeSchool }))}
      />
      <StaffSelect
        label={`Responsible for ${name}`}
        value={occupant.responsibleId}
        staff={staff}
        onChange={(staffId) => run(() => setResponsible({ stopId, staffId, wholeSchool }))}
      />
      <button
        type="button"
        aria-label={`Remove ${name}`}
        className="rounded border border-gray-300 px-2 py-0.5 hover:bg-gray-50"
        onClick={(event) => {
          event.stopPropagation();
          run(() => removeStudentStop({ stopId }));
        }}
      >
        Remove
      </button>
    </div>
  );
}

export function SeatOccupant(props: SeatOccupantProps) {
  const { occupant, routeId, isEditable } = props;
  const handleDragStart = (event: DragEvent) => {
    const source: AssignmentSource = { kind: 'routed', stopId: occupant.stopId, routeId };
    event.dataTransfer.setData('application/json', JSON.stringify(source));
  };
  const details = [
    occupant.schoolName,
    formatTime(occupant.dismissalTime),
    occupant.schoolAddress,
  ].filter(Boolean);

  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: dragging is a pointer-only shortcut; removing and typing the name elsewhere is the keyboard path. */}
      <div
        className="min-w-0 flex-1"
        draggable={isEditable}
        onDragStart={isEditable ? handleDragStart : undefined}
      >
        <div className={`font-medium ${occupant.notComing ? 'text-red-800 line-through' : ''}`}>
          {occupant.name}{' '}
          {occupant.needsBooster && (
            <span className="rounded bg-orange-100 px-1 text-[10px] text-orange-700">booster</span>
          )}
        </div>
        {occupant.notComing && (
          <div className="font-semibold text-red-700">
            Should not be on this trip: {occupant.notComing}.{' '}
            {isEditable
              ? 'Take them off, then send the trip again if it went out.'
              : 'This trip is locked, so tell the driver directly.'}
          </div>
        )}
        <div className="text-[var(--color-muted)]">{details.join(' · ')}</div>
      </div>
      {isEditable && <OccupantControls {...props} />}
    </>
  );
}
