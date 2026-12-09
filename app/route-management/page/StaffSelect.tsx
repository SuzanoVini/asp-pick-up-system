'use client';

import type { StaffOnDate } from '@/lib/routes/management-types';

interface StaffSelectProps {
  label: string;
  /** Anyone can be chosen, but someone without this role is marked. */
  role?: 'driver' | 'helper';
  value: string | null;
  staff: StaffOnDate[];
  onChange: (staffId: string | null) => void;
}

function describe(member: StaffOnDate, role: StaffSelectProps['role']): string {
  if (!member.isWorking) {
    return `${member.name} (not working)`;
  }
  return role && !member.capabilities.includes(role)
    ? `${member.name} (not a ${role})`
    : member.name;
}

/** Picks from whoever works that day. */
export function StaffSelect({ label, role, value, staff, onChange }: StaffSelectProps) {
  const options = staff.filter((member) => member.isWorking || member.id === value);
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
      <option value="">-</option>
      {options.map((member) => (
        <option key={member.id} value={member.id}>
          {describe(member, role)}
        </option>
      ))}
    </select>
  );
}
