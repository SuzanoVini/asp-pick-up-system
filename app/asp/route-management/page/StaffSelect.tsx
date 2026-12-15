'use client';

import type { StaffOnDate } from '@/asp/_lib/routes/management-types';

interface StaffSelectProps {
  label: string;
  /** Lists only who can fill this role. */
  role?: 'driver' | 'helper';
  value: string | null;
  staff: StaffOnDate[];
  /** What choosing nobody means here. */
  emptyLabel?: string;
  onChange: (staffId: string | null) => void;
}

/** A driver can also help; someone who is only a helper cannot drive. The database holds to this too. */
export function canFill(capabilities: string[], role: 'driver' | 'helper'): boolean {
  return capabilities.includes('driver') || (role === 'helper' && capabilities.includes('helper'));
}

function describe(member: StaffOnDate): string {
  return member.isWorking ? member.name : `${member.name} (not working)`;
}

/** Picks from whoever works that day. */
export function StaffSelect({
  label,
  role,
  value,
  staff,
  emptyLabel = '-',
  onChange,
}: StaffSelectProps) {
  const options = staff.filter(
    (member) =>
      member.id === value || (member.isWorking && (!role || canFill(member.capabilities, role)))
  );
  return (
    <select
      aria-label={label}
      value={value ?? ''}
      // The row it is in may be waiting for a click or key to seat a child.
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      onChange={(event) => onChange(event.target.value || null)}
      className="rounded border border-gray-300 px-1 py-0.5 text-xs"
    >
      <option value="">{emptyLabel}</option>
      {options.map((member) => (
        <option key={member.id} value={member.id}>
          {describe(member)}
        </option>
      ))}
    </select>
  );
}
