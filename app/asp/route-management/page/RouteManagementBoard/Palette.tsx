import type { UnroutedStudent } from '@/asp/_lib/routes/management';
import type { StaffOnDate } from '@/asp/_lib/routes/management-types';
import type { AssignmentSource } from '../assignment-resolver';

interface PaletteProps {
  students: UnroutedStudent[];
  staff: StaffOnDate[];
  armed: AssignmentSource | null;
  onArm: (source: AssignmentSource | null) => void;
}

const chipClass = 'rounded border border-gray-300 bg-white px-2 py-1 text-xs';

/** Children to seat and staff, to drag onto the board. */
export function Palette({ students, staff, armed, onArm }: PaletteProps) {
  if (students.length === 0 && staff.length === 0) {
    return null;
  }
  return (
    <div className="space-y-2 rounded-lg border border-gray-200 bg-gray-50 p-3">
      <div className="flex flex-wrap gap-1">
        {students.map((student) => {
          const source: AssignmentSource = { kind: 'unrouted', studentId: student.id };
          const isArmed = armed?.kind === 'unrouted' && armed.studentId === student.id;
          return (
            <button
              key={student.id}
              type="button"
              draggable
              aria-pressed={isArmed}
              className={`${chipClass} ${isArmed ? 'ring-2 ring-[var(--color-primary)]' : ''}`}
              onDragStart={(event) =>
                event.dataTransfer.setData('application/json', JSON.stringify(source))
              }
              onClick={() => onArm(isArmed ? null : source)}
            >
              {student.name} - {student.schoolName}
              {student.needsBooster && ' (booster)'}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-1">
        {staff.map((member) => (
          // biome-ignore lint/a11y/noStaticElementInteractions: dragging is a pointer-only shortcut; each trip's driver and helper lists are the keyboard path.
          <span
            key={member.id}
            draggable
            className={chipClass}
            onDragStart={(event) => event.dataTransfer.setData('text/staff-id', member.id)}
          >
            {member.name}
          </span>
        ))}
      </div>
    </div>
  );
}
