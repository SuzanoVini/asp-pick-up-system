'use client';

import { useState } from 'react';
import { assignStudent, changeSeat, moveStudentStop } from '@/asp/_actions/route-seats';
import { addTrip } from '@/asp/_actions/route-trips';
import { Checkbox } from '@/asp/_components/ui/RecordForm/fields';
import type { BoardTrip } from '@/asp/_lib/routes/load-board';
import type { UnroutedStudent } from '@/asp/_lib/routes/management';
import type { ManagedVehicleRow, StaffOnDate } from '@/asp/_lib/routes/management-types';
import { suggestSeats } from '@/asp/_lib/routes/suggest-seats';
import {
  type AssignmentSource,
  type AssignmentTarget,
  resolveStudentAssignment,
} from './assignment-resolver';
import { ExportButton } from './RouteExportButton';
import { Palette } from './RouteManagementBoard/Palette';
import { Suggestions } from './RouteManagementBoard/Suggestions';
import { TripCard } from './RouteManagementBoard/TripCard';
import { useEdit } from './useEdit';

interface BoardProps {
  planId: string;
  trips: BoardTrip[];
  unroutedStudents: UnroutedStudent[];
  vehicles: ManagedVehicleRow[];
  staff: StaffOnDate[];
}

/**
 * The pickup board: one card per trip, one row per seat. A seat accepts a child by drag, by click
 * after picking one at the top, or by typing a name. All three resolve through the same handler.
 */
export function RouteManagementBoard({ planId, trips, unroutedStudents, ...props }: BoardProps) {
  const { run, pending, error } = useEdit();
  const [armed, setArmed] = useState<AssignmentSource | null>(null);
  const [wholeSchool, setWholeSchool] = useState(true);

  function seat(target: AssignmentTarget, dragged?: AssignmentSource) {
    const source = dragged ?? armed;
    if (!source) {
      return;
    }
    setArmed(null);
    const resolution = resolveStudentAssignment({ source, target });
    if (resolution.action === 'assign') {
      run(() => assignStudent(resolution));
    } else if (resolution.action === 'reposition') {
      run(() => changeSeat(resolution));
    } else if (resolution.action === 'move') {
      run(() => moveStudentStop(resolution));
    }
  }

  return (
    <section className={`space-y-4 ${pending ? 'opacity-60' : ''}`} aria-busy={pending}>
      {error && (
        <p role="alert" className="rounded bg-red-50 px-2 py-1 text-xs text-red-700">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="rounded border border-gray-300 px-2 py-1 text-xs font-medium hover:bg-gray-50"
          onClick={() => run(() => addTrip({ planId, vehicleId: null }))}
        >
          Add trip
        </button>
        <Checkbox checked={wholeSchool} onChange={setWholeSchool}>
          Fill in the whole school (responsible only where nobody is chosen yet)
        </Checkbox>
        {armed && <span className="text-xs text-gray-500">Pick a seat…</span>}
        <div className="ml-auto">
          <div className="flex gap-2">
            <ExportButton planId={planId} label="Download PDFs" />
            <ExportButton planId={planId} label="Share on WhatsApp" whatsApp />
          </div>
        </div>
      </div>

      <Suggestions suggestions={suggestSeats(trips, unroutedStudents)} run={run} />
      <Palette
        students={unroutedStudents}
        staff={props.staff.filter((member) => member.isWorking)}
        armed={armed}
        onArm={setArmed}
      />

      {trips.length === 0 && <p className="text-center text-sm text-gray-500">No trips yet.</p>}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {trips.map((trip) => (
          <TripCard
            key={trip.id}
            {...props}
            trip={trip}
            planId={planId}
            unroutedStudents={unroutedStudents}
            isArmed={armed !== null}
            wholeSchool={wholeSchool}
            run={run}
            onSeat={seat}
          />
        ))}
      </div>
    </section>
  );
}
