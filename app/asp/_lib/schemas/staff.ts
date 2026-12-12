import { z } from 'zod';
import { WEEKDAYS } from '@/asp/_lib/utils/weekdays';

const role = z.string().trim().min(1).max(50);

const fields = z.object({
  name: z.string().trim().min(1).max(500),
  capabilities: z.array(role).min(1).max(20),
  standing_days: z.array(z.enum(WEEKDAYS)),
  is_active: z.boolean(),
});

// Defaults apply only when creating. In an update they would overwrite what was not sent.
export const createStaffSchema = fields.extend({
  standing_days: fields.shape.standing_days.default([...WEEKDAYS]),
  is_active: fields.shape.is_active.default(true),
});

export const updateStaffSchema = fields.partial();

export type CreateStaffInput = z.infer<typeof createStaffSchema>;
export type UpdateStaffInput = z.infer<typeof updateStaffSchema>;
