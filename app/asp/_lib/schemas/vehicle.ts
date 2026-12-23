import { z } from 'zod';
import { isoDateSchema } from './route-management-schemas';

const fields = z.object({
  name: z.string().trim().min(1).max(500),
  total_seats: z.number().int().positive(),
  kids_seats: z.number().int().positive(),
  booster_seats: z.number().int().nonnegative(),
  license_plate: z.string().trim().max(20).nullable().optional(),
  is_active: z.boolean(),
  is_walking: z.boolean().optional(),
  is_automatic: z.boolean().optional(),
  sort_order: z.number().int().optional(),
  default_driver_id: z.guid().nullable().optional(),
  default_helper_id: z.guid().nullable().optional(),
  in_use_from: isoDateSchema.nullable().optional(),
  in_use_until: isoDateSchema.nullable().optional(),
  seats_change_on: isoDateSchema.nullable().optional(),
  next_kids_seats: z.number().int().positive().nullable().optional(),
  next_booster_seats: z.number().int().nonnegative().nullable().optional(),
});

type Dates = Partial<
  Pick<
    z.infer<typeof fields>,
    'in_use_from' | 'in_use_until' | 'seats_change_on' | 'next_kids_seats'
  >
>;

/** The database holds these too; here they come back as a sentence beside the field. */
const datesInOrder = <T extends z.ZodType<Dates>>(schema: T) =>
  schema
    .refine(
      (van) => !(van.in_use_from && van.in_use_until) || van.in_use_until >= van.in_use_from,
      {
        message: 'After the first day',
        path: ['in_use_until'],
      }
    )
    .refine((van) => !van.seats_change_on || van.next_kids_seats, {
      message: 'How many from that day?',
      path: ['next_kids_seats'],
    });

// Defaults apply only when creating. In an update they would overwrite what was not sent.
export const createVehicleSchema = datesInOrder(
  fields.extend({
    booster_seats: fields.shape.booster_seats.default(0),
    is_active: fields.shape.is_active.default(true),
  })
);

export const updateVehicleSchema = datesInOrder(fields.partial());

export type CreateVehicleInput = z.infer<typeof createVehicleSchema>;
export type UpdateVehicleInput = z.infer<typeof updateVehicleSchema>;
