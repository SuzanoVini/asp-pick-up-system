import { z } from 'zod';
import { isoDateSchema } from './route-management-schemas';

export const waitlistStatusEnum = z.enum(['waiting', 'offered', 'enrolled', 'declined']);

const blankIsNull = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? null : value), schema.nullable().optional());

// No status here: an entry is created waiting, and only the offer, decline and enroll actions
// move it on. Zod drops a status sent anyway.
export const waitlistEntrySchema = z
  .object({
    child_name: z.string().trim().min(1).max(500),
    date_of_birth: blankIsNull(isoDateSchema),
    school_id: blankIsNull(z.guid()),
    // A school not in the list yet.
    school_name: blankIsNull(z.string().trim().max(500)),
    parent_name: blankIsNull(z.string().trim().max(500)),
    parent_email: blankIsNull(z.string().trim().email().max(500)),
    parent_phone: blankIsNull(z.string().trim().max(50)),
    intended_days: z
      .array(z.enum(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']))
      .nullable()
      .optional(),
    notes: blankIsNull(z.string().trim().max(2000)),
    reply_by: blankIsNull(isoDateSchema),
  })
  // One school or the other, never both.
  .transform((entry) => (entry.school_id ? { ...entry, school_name: null } : entry));

export type WaitlistEntryInput = z.input<typeof waitlistEntrySchema>;
