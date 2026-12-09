import type { DragEvent } from 'react';
import type { StaffOnDate } from '@/lib/routes/management-types';
import { StaffSelect } from '../StaffSelect';

interface StaffSeatProps {
  role: 'driver' | 'helper';
  staff: StaffOnDate[];
  value: string | null;
  name: string | null;
  isEditable: boolean;
  onChange: (staffId: string | null) => void;
}

export function StaffSeat({ role, staff, value, name, isEditable, onChange }: StaffSeatProps) {
  const handleDrop = (event: DragEvent) => {
    event.preventDefault();
    const staffId = event.dataTransfer.getData('text/staff-id');
    if (staffId) {
      onChange(staffId);
    }
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: drop target for staff chips; dragging is a pointer-only shortcut and the list is the keyboard path.
    <div
      data-seat-kind={role}
      className="flex items-center justify-between rounded px-2 py-1.5 text-xs"
      onDragOver={isEditable ? (event) => event.preventDefault() : undefined}
      onDrop={isEditable ? handleDrop : undefined}
    >
      <span className="font-semibold uppercase text-[var(--color-muted)]">{role}</span>
      {isEditable ? (
        <StaffSelect label={role} role={role} value={value} staff={staff} onChange={onChange} />
      ) : (
        <span>{name ?? '-'}</span>
      )}
    </div>
  );
}
