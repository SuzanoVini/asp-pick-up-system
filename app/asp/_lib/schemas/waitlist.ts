import { z } from 'zod';
import { isoDateSchema } from './route-management-schemas';

export const waitlistStatusEnum = z.enum(['waiting', 'offered', 'enrolled', 'declined']);

const blankIsNull = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? null : value), schema.nullable().optional());

const newSchoolSchema = z.object({
  name: z.string().trim().min(1, 'Enter the school').max(500),
  address: z.string().trim().min(1, 'Enter its address').max(1000),
  dismissal_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:00)?$/, 'Enter a time'),
});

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
    new_school: newSchoolSchema.nullable().optional(),
    parent_name: blankIsNull(z.string().trim().max(500)),
    parent_email: blankIsNull(z.string().trim().email().max(500)),
    parent_phone: blankIsNull(z.string().trim().max(50)),
    intended_days: z
      .array(z.enum(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']))
      .nullable()
      .optional(),
    notes: blankIsNull(z.string().trim().max(2000)),
    reply_by: blankIsNull(isoDateSchema),
    start_on: blankIsNull(isoDateSchema),
    // Which years' lists a new entry goes on. Left out, the current one.
    school_years: z.array(z.guid()).min(1, 'Choose a school year').max(5).optional(),
  })
  // One school per entry: a new one wins, then one not served yet, then one from the list.
  .transform(({ new_school: newSchool, school_years: years, ...entry }) => ({
    ...entry,
    years,
    newSchool: newSchool ?? null,
    school_id: newSchool || entry.prospect_id ? null : (entry.school_id ?? null),
    prospect_id: newSchool ? null : (entry.prospect_id ?? null),
  }));

export type WaitlistEntryInput = z.input<typeof waitlistEntrySchema>;

/** A family asking whether they could join: only what the routes need to know. */
export const schoolCheckSchema = z
  .object({
    school_id: blankIsNull(z.guid()),
    prospect_id: blankIsNull(z.guid()),
    new_school: newSchoolSchema.nullable().optional(),
    date_of_birth: blankIsNull(isoDateSchema),
    intended_days: z.array(z.enum(['Mon', 'Tue', 'Wed', 'Thu', 'Fri'])).min(1, 'Pick a day'),
  })
  .refine((check) => check.new_school || check.prospect_id || check.school_id, 'Choose a school')
  .transform(({ new_school: newSchool, ...check }) => ({
    ...check,
    newSchool: newSchool ?? null,
    school_id: newSchool || check.prospect_id ? null : (check.school_id ?? null),
    prospect_id: newSchool ? null : (check.prospect_id ?? null),
  }));

export type SchoolCheckInput = z.input<typeof schoolCheckSchema>;

const days = z.array(z.enum(['Mon', 'Tue', 'Wed', 'Thu', 'Fri'])).min(1, 'Pick a day');

/** An offer, with the days the owner saw a seat for when making it. */
const seen = z.array(z.string()).max(5);
export const offerSchema = z.object({ days, seen });
export type OfferInput = z.input<typeof offerSchema>;

export const acceptSchema = z.object({ days, seen, from: blankIsNull(isoDateSchema) });
export type AcceptInput = z.input<typeof acceptSchema>;
