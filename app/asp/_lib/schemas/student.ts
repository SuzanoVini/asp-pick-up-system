import { z } from 'zod';
import { isoDateSchema } from './route-management-schemas';

export const studentStatusEnum = z.enum(['active', 'pending', 'former']);

const fields = z.object({
  name: z.string().trim().min(1).max(500),
  // Every child goes to a school; the database insists too.
  school_id: z.guid('Choose a school'),
  /** The same person in the gym app, so a cancellation there reaches this child. */
  member_id: z.guid().nullable().optional(),
  date_of_birth: isoDateSchema.nullable().optional(),
  home_address: z.string().trim().max(2000).nullable().optional(),
  uses_home_drop_off: z.boolean(),
  dismissal_time: z.string().nullable().optional(),
  early_dismissal_time: z.string().nullable().optional(),
  first_pickup_date: isoDateSchema.nullable().optional(),
  status: studentStatusEnum,
  comments_pickup: z.string().trim().max(2000).nullable().optional(),
  comments_dropoff: z.string().trim().max(2000).nullable().optional(),
});

// Defaults apply only when creating. In an update they would overwrite what was not sent.
export const createStudentSchema = fields.extend({
  uses_home_drop_off: fields.shape.uses_home_drop_off.default(false),
  status: fields.shape.status.default('active'),
});

export const updateStudentSchema = fields.partial();

export type CreateStudentInput = z.infer<typeof createStudentSchema>;
export type UpdateStudentInput = z.infer<typeof updateStudentSchema>;
