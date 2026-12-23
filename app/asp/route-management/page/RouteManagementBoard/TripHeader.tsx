'use client';

import { useState } from 'react';
import {
  addTrip,
  removeTrip,
  setTripLabel,
  setTripNotes,
  setTripVehicle,
} from '@/asp/_actions/route-trips';
import { ConfirmDialog } from '@/asp/_components/ui/ConfirmDialog';
import type { TripView } from '@/asp/_lib/routes/management';
import type { ManagedVehicleRow } from '@/asp/_lib/routes/management-types';
import { EditableText } from '../EditableText';
import type { RunEdit } from '../useEdit';

const buttonClass = 'rounded border border-gray-300 px-2 py-1 text-xs font-medium hover:bg-gray-50';

interface TripHeaderProps {
  trip: TripView;
  planId: string;
  vehicles: ManagedVehicleRow[];
  run: RunEdit;
}

function VehicleSelect({ trip, vehicles, run }: Omit<TripHeaderProps, 'planId'>) {
  const isInUse = vehicles.some((vehicle) => vehicle.id === trip.vehicleId);
  // The board keeps the vehicles' own order; a list to pick from is by name.
  const byName = [...vehicles].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <select
      aria-label="Vehicle"
      value={trip.vehicleId}
      className="rounded border border-gray-300 px-2 py-1 text-xs"
      onChange={(event) => {
        const vehicleId = event.target.value || null;
        run(() => setTripVehicle({ routeId: trip.id, vehicleId }));
      }}
    >
      <option value="">Choose a vehicle</option>
      {trip.vehicleId !== '' && !isInUse && (
        <option value={trip.vehicleId}>{trip.vehicleName} (not in use)</option>
      )}
      {byName.map((vehicle) => (
        <option key={vehicle.id} value={vehicle.id}>
          {vehicle.name}
        </option>
      ))}
    </select>
  );
}

/** A trip's vehicle and name, and buttons to repeat or remove it. */
export function TripHeader({ trip, planId, vehicles, run }: TripHeaderProps) {
  const [removing, setRemoving] = useState(false);
  const count = trip.stops.length;

  if (!trip.isEditable) {
    return <h2 className="mb-3 font-semibold text-gray-900">{trip.vehicleName}</h2>;
  }

  const remove = () => run(() => removeTrip({ routeId: trip.id, confirmed: count > 0 }));
  return (
    <>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="font-semibold text-gray-900">{trip.vehicleName}</h2>
        <div className="flex gap-1">
          {trip.vehicleId !== '' && (
            <button
              type="button"
              className={buttonClass}
              onClick={() => run(() => addTrip({ planId, vehicleId: trip.vehicleId }))}
            >
              Add trip
            </button>
          )}
          <button
            type="button"
            className={buttonClass}
            onClick={() => (count > 0 ? setRemoving(true) : remove())}
          >
            Remove trip
          </button>
        </div>
      </div>
      <div className="mb-2 flex flex-wrap gap-2">
        <VehicleSelect trip={trip} vehicles={vehicles} run={run} />
        <EditableText
          label="Trip name"
          placeholder="Trip name"
          value={trip.typedLabel ?? ''}
          className="w-28"
          onSave={(label) => run(() => setTripLabel({ routeId: trip.id, label }))}
        />
        <EditableText
          label="Notes for the PDF"
          placeholder="Notes for the PDF (optional)"
          value={trip.notes ?? ''}
          maxLength={300}
          className="min-w-48 flex-1"
          onSave={(notes) => run(() => setTripNotes({ routeId: trip.id, notes }))}
        />
      </div>
      <ConfirmDialog
        open={removing}
        title="Remove trip"
        message={`${trip.vehicleName} has ${count} ${count === 1 ? 'child' : 'children'} on it. They will need new seats.`}
        confirmLabel="Remove trip"
        destructive
        onConfirm={() => {
          setRemoving(false);
          remove();
        }}
        onCancel={() => setRemoving(false)}
      />
    </>
  );
}
