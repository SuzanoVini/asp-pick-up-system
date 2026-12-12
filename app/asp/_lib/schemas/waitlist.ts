import { z } from 'zod';
import { isoDateSchema } from './route-management-schemas';

export const waitlistStatusEnum = z.enum(['waiting', 'offered', 'enrolled', 'declined']);

const fields = z.object({
  child_name: z.string().trim().min(1).max(500),
  date_of_birth: isoDateSchema.nullable().optional(),
  school_name: z.string().trim().max(500).nullable().optional(),
  parent_name: z.string().trim().max(500).nullable().optional(),
  parent_email: z.string().trim().email().max(500).nullable().optional(),
  parent_phone: z.string().trim().max(50).nullable().optional(),
  intended_days: z
    .array(z.enum(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']))
    .nullable()
    .optional(),
  status: waitlistStatusEnum,
});

// Defaults apply only when creating. In an update they would overwrite what was not sent.
export const createWaitlistSchema = fields.extend({
  status: fields.shape.status.default('waiting'),
});

export const updateWaitlistSchema = fields.partial();

export type CreateWaitlistInput = z.infer<typeof createWaitlistSchema>;
export type UpdateWaitlistInput = z.infer<typeof updateWaitlistSchema>;
