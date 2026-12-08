import type { DragEvent } from 'react';

interface StaffSeatProps {
  role: 'driver' | 'helper';
  staffName: string | null;
  editable: boolean;
  onAssignStaff: ((staffId: string) => void) | undefined;
}

export function StaffSeat({ role, staffName, editable, onAssignStaff }: StaffSeatProps) {
  const handleDrop = (event: DragEvent) => {
    event.preventDefault();
    const staffId = event.dataTransfer.getData('text/staff-id');
    if (staffId) {
      onAssignStaff?.(staffId);
    }
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: drop target for staff chips; dragging is a pointer-only shortcut and the lane's driver/helper selects remain the keyboard path.
    <div
      data-seat-kind={role}
      className="flex items-center justify-between rounded px-2 py-1.5 text-xs"
      onDragOver={editable ? (event) => event.preventDefault() : undefined}
      onDrop={editable ? handleDrop : undefined}
    >
      <span className="font-semibold uppercase text-[var(--color-muted)]">{role}</span>
      <span>{staffName ?? 'open'}</span>
    </div>
  );
}
