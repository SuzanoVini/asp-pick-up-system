import type { DragEvent } from 'react';
import type { AssignmentSource } from '../assignment-resolver';
import type { StudentSeatRow } from '../seat-template';

interface SeatOccupantProps {
  row: StudentSeatRow;
  stopId: string;
  routeId: string;
  editable: boolean;
  onMoveUp: (() => void) | undefined;
  onMoveDown: (() => void) | undefined;
  canMoveUp: boolean;
  canMoveDown: boolean;
}

interface MoveButtonProps {
  label: string;
  disabled: boolean;
  onMove: (() => void) | undefined;
}

// stopPropagation: the row itself is a click-to-assign target when a source is
// armed, so a reorder click must not also assign here.
function MoveButton({ label, disabled, onMove }: MoveButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        onMove?.();
      }}
    >
      {label}
    </button>
  );
}

function occupantSummary(row: StudentSeatRow): string {
  return [
    row.schoolName,
    row.responsibleStaffName ?? 'unassigned',
    row.dismissalTime ?? '',
    row.schoolAddress ?? '',
  ].join(' · ');
}

export function SeatOccupant(props: SeatOccupantProps) {
  const { row, stopId, routeId, editable } = props;
  const handleDragStart = (event: DragEvent) => {
    const source: AssignmentSource = { kind: 'routed', stopId, routeId };
    event.dataTransfer.setData('application/json', JSON.stringify(source));
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: drag source for moving an assigned student; the Move up/down buttons and type-ahead cover the same operations by keyboard.
    <div
      className="flex-1"
      draggable={editable}
      onDragStart={editable ? handleDragStart : undefined}
    >
      <div className="font-medium">
        {row.occupantName} {row.needsBooster && <span title="Needs booster">booster</span>}
      </div>
      <div className="text-[var(--color-muted)]">{occupantSummary(row)}</div>
      {editable && (
        <div
          data-order-index={row.orderIndex ?? undefined}
          className="mt-1 flex items-center gap-2 text-[10px]"
        >
          <span>Order: {row.orderIndex}</span>
          <MoveButton label="Move up" disabled={!props.canMoveUp} onMove={props.onMoveUp} />
          <MoveButton label="Move down" disabled={!props.canMoveDown} onMove={props.onMoveDown} />
        </div>
      )}
    </div>
  );
}
