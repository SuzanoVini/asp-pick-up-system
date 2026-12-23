'use client';

import { createVehicleAction, updateVehicleAction } from '@/asp/_actions/vehicles';
import { FormField } from '@/asp/_components/ui/FormField';
import { RecordForm } from '@/asp/_components/ui/RecordForm';
import { Checkbox, TextField } from '@/asp/_components/ui/RecordForm/fields';
import { initialValues, useRecordForm } from '@/asp/_hooks/useRecordForm';
import type { Row } from '@/asp/_lib/supabase/types';

interface VehicleFormProps {
  vehicle?: Row<'asp_vehicles'> | undefined;
  onClose: () => void;
}

const DEFAULTS = {
  name: '',
  total_seats: 8,
  kids_seats: 6,
  booster_seats: 2,
  license_plate: '',
  is_walking: false,
  is_active: true,
  in_use_from: '',
  in_use_until: '',
  seats_change_on: '',
  next_kids_seats: '' as string | number,
  next_booster_seats: '' as string | number,
};

/** Other seats from a day on, or none planned. */
const nextSeats = (values: typeof DEFAULTS) =>
  values.seats_change_on
    ? {
        seats_change_on: values.seats_change_on,
        next_kids_seats: Number(values.next_kids_seats) || null,
        next_booster_seats: values.is_walking ? 0 : Number(values.next_booster_seats),
      }
    : { seats_change_on: null, next_kids_seats: null, next_booster_seats: null };

export function VehicleForm({ vehicle, onClose }: VehicleFormProps) {
  const form = useRecordForm({
    initial: initialValues(DEFAULTS, vehicle),
    onClose,
    save: (values) => {
      const data = {
        ...values,
        total_seats: Number(values.total_seats),
        kids_seats: Number(values.kids_seats),
        booster_seats: values.is_walking ? 0 : Number(values.booster_seats),
        license_plate: values.is_walking ? null : values.license_plate || null,
        in_use_from: values.in_use_from || null,
        in_use_until: values.in_use_until || null,
        ...nextSeats(values),
      };
      return vehicle ? updateVehicleAction(vehicle.id, data) : createVehicleAction(data);
    },
  });

  return (
    <RecordForm
      title={vehicle ? 'Edit Vehicle' : 'Add Vehicle'}
      submitLabel={vehicle ? 'Update' : 'Create'}
      saving={form.saving}
      formError={form.errors._form?.[0]}
      onSubmit={form.handleSubmit}
      onCancel={onClose}
    >
      <TextField label="Name" required {...form.field('name')} />
      <FormField label="Walking">
        <Checkbox
          checked={form.values.is_walking}
          onChange={(checked) => form.set('is_walking', checked)}
        >
          On foot: no plate and no boosters
        </Checkbox>
      </FormField>
      <div className="grid grid-cols-3 gap-4">
        <TextField
          label="Total Seats"
          required
          type="number"
          min={1}
          {...form.field('total_seats')}
        />
        <TextField
          label="Kids Seats"
          required
          type="number"
          min={1}
          {...form.field('kids_seats')}
        />
        {!form.values.is_walking && (
          <TextField label="Booster Seats" type="number" min={0} {...form.field('booster_seats')} />
        )}
      </div>
      {!form.values.is_walking && (
        <TextField label="License Plate" {...form.field('license_plate')} />
      )}
      <div className="grid gap-x-4 sm:grid-cols-2">
        <TextField label="In use from (if later)" type="date" {...form.field('in_use_from')} />
        <TextField label="Last day in use" type="date" {...form.field('in_use_until')} />
      </div>
      <div className="grid gap-x-4 sm:grid-cols-3">
        <TextField label="Seats change on" type="date" {...form.field('seats_change_on')} />
        {form.values.seats_change_on && (
          <>
            <TextField
              label="Kids seats from then"
              type="number"
              min={1}
              {...form.field('next_kids_seats')}
            />
            <TextField
              label="Booster seats from then"
              type="number"
              min={0}
              {...form.field('next_booster_seats')}
            />
          </>
        )}
      </div>
      {vehicle && (
        <FormField label="Active">
          <Checkbox
            checked={form.values.is_active}
            onChange={(checked) => form.set('is_active', checked)}
          >
            Vehicle is active
          </Checkbox>
        </FormField>
      )}
    </RecordForm>
  );
}
