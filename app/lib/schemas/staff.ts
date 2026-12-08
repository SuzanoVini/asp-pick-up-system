import { z } from 'zod';

const capability = z.enum(['driver', 'helper']);

const fields = z.object({
  name: z.string().trim().min(1).max(500),
  capabilities: z.array(capability).min(1).max(2),
  is_active: z.boolean(),
});

// Defaults apply only when creating. In an update they would overwrite what was not sent.
export const createStaffSchema = fields.extend({
  is_active: fields.shape.is_active.default(true),
});

export const updateStaffSchema = fields.partial();

export type CreateStaffInput = z.infer<typeof createStaffSchema>;
export type UpdateStaffInput = z.infer<typeof updateStaffSchema>;
