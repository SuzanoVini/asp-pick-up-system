'use client';

import { assignSchoolGroup } from '@/asp/_actions/route-seats';
import { setTripStaff } from '@/asp/_actions/route-trips';
import type { BoardTrip } from '@/asp/_lib/routes/load-board';
import type { UnroutedStudent } from '@/asp/_lib/routes/management';
import type { ManagedVehicleRow, StaffOnDate } from '@/asp/_lib/routes/management-types';
import type { AssignmentSource, AssignmentTarget } from '../assignment-resolver';
import { SeatRow } from '../SeatRow';
import type { RunEdit } from '../useEdit';
import { StaffSeat } from './StaffSeat';
import { TripHeader } from './TripHeader';

interface TripCardProps {
  trip: BoardTrip;
  planId: string;
  vehicles: ManagedVehicleRow[];
  staff: StaffOnDate[];
  unroutedStudents: UnroutedStudent[];
  isArmed: boolean;
  wholeSchool: boolean;
  run: RunEdit;
  onSeat: (target: AssignmentTarget, source?: AssignmentSource) => void;
}

/** As on the sheet: green with some to spare, yellow with exactly enough, red with too few. */
function BoosterCount({ trip }: { trip: BoardTrip }) {
  const spare = trip.boosterSeats - trip.boosterRequiredCount;
  const enough = spare > 0 ? 'text-green-700' : 'text-yellow-700';
  return (
    <p className={`mb-2 text-xs ${spare < 0 ? 'font-semibold text-red-700' : enough}`}>
      Boosters: {trip.boosterRequiredCount} needed, {trip.boosterSeats} in vehicle
    </p>
  );
}

export function TripCard(props: TripCardProps) {
  const { trip, staff, unroutedStudents, run, onSeat } = props;
  const schools = new Map(unroutedStudents.map((kid) => [kid.schoolId, kid.schoolName]));
  const isFull = trip.seats.every((seat) => seat.occupant);
  const hasVehicle = trip.vehicleId !== '';

  return (
    <article className="rounded-lg border border-gray-200 bg-white p-4">
      <TripHeader trip={trip} planId={props.planId} vehicles={props.vehicles} run={run} />
      {hasVehicle && !trip.isWalking && <BoosterCount trip={trip} />}
      {trip.exported && (
        <p
          className={`mb-2 text-xs ${trip.exported.isCurrent ? 'text-gray-500' : 'text-amber-700'}`}
        >
          {trip.exported.isCurrent
            ? `Exported (version ${trip.exported.version})`
            : `Changed since version ${trip.exported.version} was exported`}
        </p>
      )}
      {!hasVehicle && <p className="text-xs text-gray-500">Choose a vehicle to see its seats.</p>}
      <div className="divide-y divide-gray-100">
        {trip.seats.map((seat) => (
          <SeatRow
            key={seat.seatNumber}
            seat={seat}
            routeId={trip.id}
            isEditable={trip.isEditable}
            isArmed={props.isArmed}
            wholeSchool={props.wholeSchool}
            staff={staff}
            students={unroutedStudents}
            run={run}
            onSeat={(source) =>
              onSeat(
                {
                  routeId: trip.id,
                  seatNumber: seat.seatNumber,
                  occupiedByStopId: seat.occupant?.stopId ?? null,
                },
                source
              )
            }
          />
        ))}
        {(['helper', 'driver'] as const).map((role) => (
          <StaffSeat
            key={role}
            role={role}
            staff={staff}
            value={role === 'driver' ? trip.driverId : trip.helperId}
            name={role === 'driver' ? trip.driverName : trip.helperName}
            pinned={trip.pinned[role]}
            isEditable={trip.isEditable}
            onChange={(staffId) => run(() => setTripStaff({ routeId: trip.id, role, staffId }))}
          />
        ))}
      </div>
      {trip.isEditable && !isFull && (
        <div className="mt-4 flex flex-wrap gap-1">
          {[...schools].map(([schoolId, name]) => (
            <button
              key={schoolId}
              type="button"
              className="rounded border border-gray-300 px-2 py-1 text-xs font-medium hover:bg-gray-50"
              onClick={() => run(() => assignSchoolGroup({ routeId: trip.id, schoolId }))}
            >
              Assign all {name}
            </button>
          ))}
        </div>
      )}
    </article>
  );
}
