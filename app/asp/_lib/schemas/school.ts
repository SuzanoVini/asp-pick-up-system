import { z } from 'zod';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:\d{2})?$/, 'Enter a time');

const schoolFields = z.object({
  name: z.string().trim().min(1).max(500),
  address: z.string().trim().max(2000).nullable(),
  standard_dismissal_time: time,
  early_dismissal_time: time,
  weekday_dismissal_times: z.partialRecord(z.enum(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']), time),
  status: z.enum(['active', 'inactive']),
});

// No defaults here: a default in a partial update would overwrite what was not sent.
export const updateSchoolSchema = schoolFields.partial();
export const createSchoolSchema = updateSchoolSchema.required({ name: true });
