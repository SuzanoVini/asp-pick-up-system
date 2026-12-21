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
    // A school not served yet, already on the waitlist.
    prospect_id: blankIsNull(z.guid()),
    // Or one not served yet to add: enough to find it on the map and time its pickup.
    new_school: z
      .object({
        name: z.string().trim().min(1, 'Enter the school').max(500),
        address: z.string().trim().min(1, 'Enter its address').max(1000),
        dismissal_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:00)?$/, 'Enter a time'),
      })
      .nullable()
      .optional(),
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
  // One school per entry: a new one wins, then one not served yet, then one from the list.
  .transform(({ new_school: newSchool, ...entry }) => ({
    ...entry,
    newSchool: newSchool ?? null,
    school_id: newSchool || entry.prospect_id ? null : (entry.school_id ?? null),
    prospect_id: newSchool ? null : (entry.prospect_id ?? null),
  }));

export type WaitlistEntryInput = z.input<typeof waitlistEntrySchema>;
