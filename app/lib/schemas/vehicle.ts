import { z } from 'zod';

const fields = z.object({
  name: z.string().trim().min(1).max(500),
  total_seats: z.number().int().positive(),
  kids_seats: z.number().int().positive(),
  booster_seats: z.number().int().nonnegative(),
  license_plate: z.string().trim().max(20).nullable().optional(),
  is_active: z.boolean(),
});

// Defaults apply only when creating. In an update they would overwrite what was not sent.
export const createVehicleSchema = fields.extend({
  booster_seats: fields.shape.booster_seats.default(0),
  is_active: fields.shape.is_active.default(true),
});

export const updateVehicleSchema = fields.partial();

export type CreateVehicleInput = z.infer<typeof createVehicleSchema>;
export type UpdateVehicleInput = z.infer<typeof updateVehicleSchema>;
