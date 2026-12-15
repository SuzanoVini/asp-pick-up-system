'use client';

import { useState } from 'react';
import { updateVehicleAction } from '@/asp/_actions/vehicles';
import { Checkbox } from '@/asp/_components/ui/RecordForm/fields';
import type { ManagedVehicleRow, StaffOnDate } from '@/asp/_lib/routes/management-types';
import { canFill } from './StaffSelect';

interface RowProps {
  vehicle: ManagedVehicleRow;
  staff: StaffOnDate[];
}

const inputClass = 'block rounded-md border border-gray-300 px-2 py-1 text-sm';

function VehicleDefaultsRow({ vehicle, staff }: RowProps) {
  const [values, setValues] = useState({
    is_automatic: vehicle.is_automatic,
    sort_order: vehicle.sort_order,
    default_driver_id: vehicle.default_driver_id,
    default_helper_id: vehicle.default_helper_id,
  });
  const [message, setMessage] = useState('');

  async function save() {
    const { error } = await updateVehicleAction(vehicle.id, values);
    setMessage((error && Object.values(error).flat()[0]) || 'Saved');
  }

  return (
    <form action={save} className="space-y-2 border-t border-gray-100 py-3">
      <p className="text-sm font-medium">{vehicle.name}</p>
      <div className="flex flex-wrap items-end gap-3">
        <Checkbox
          checked={values.is_automatic}
          onChange={(checked) => setValues({ ...values, is_automatic: checked })}
        >
          Gets a trip every day
        </Checkbox>
        <label className="text-xs text-gray-600">
          Position
          <input
            type="number"
            value={values.sort_order}
            onChange={(event) => setValues({ ...values, sort_order: Number(event.target.value) })}
            className={`${inputClass} w-20`}
          />
        </label>
        {(['driver', 'helper'] as const).map((role) => (
          <label key={role} className="text-xs text-gray-600">
            Usual {role}
            <select
              value={values[`default_${role}_id`] ?? ''}
              onChange={(event) =>
                setValues({ ...values, [`default_${role}_id`]: event.target.value || null })
              }
              className={inputClass}
            >
              <option value="">-</option>
              {staff
                .filter(
                  (member) =>
                    member.id === values[`default_${role}_id`] || canFill(member.capabilities, role)
                )
                .map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
            </select>
          </label>
        ))}
        <button
          type="submit"
          className="rounded-md border border-gray-300 px-3 py-1 text-sm hover:bg-gray-50"
        >
          Save
        </button>
        <span role="status" className="text-xs text-gray-500">
          {message}
        </span>
      </div>
    </form>
  );
}

interface VehicleDefaultsProps {
  vehicles: ManagedVehicleRow[];
  staff: StaffOnDate[];
}

/** What each vehicle's trip starts with on a new day. */
export function VehicleDefaults({ vehicles, staff }: VehicleDefaultsProps) {
  return (
    <section className="rounded-lg border border-gray-200 bg-white p-6">
      <h3 className="text-lg font-semibold">Vehicles on a new day</h3>
      <p className="mb-3 text-xs text-gray-500">
        Last week's driver and helper come first. These are for a vehicle that had no trip.
      </p>
      {vehicles.map((vehicle) => (
        <VehicleDefaultsRow key={vehicle.id} vehicle={vehicle} staff={staff} />
      ))}
    </section>
  );
}
