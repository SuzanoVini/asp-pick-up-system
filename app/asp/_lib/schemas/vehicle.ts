import { z } from 'zod';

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
});

// Defaults apply only when creating. In an update they would overwrite what was not sent.
export const createVehicleSchema = fields.extend({
  booster_seats: fields.shape.booster_seats.default(0),
  is_active: fields.shape.is_active.default(true),
});

export const updateVehicleSchema = fields.partial();

export type CreateVehicleInput = z.infer<typeof createVehicleSchema>;
export type UpdateVehicleInput = z.infer<typeof updateVehicleSchema>;
