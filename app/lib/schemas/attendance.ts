import { z } from 'zod';
import { isoDateSchema } from './route-management-schemas';

export const clearOverrideSchema = z.object({ student_id: z.guid(), date: isoDateSchema });

export const manualOverrideSchema = clearOverrideSchema.extend({
  status: z.enum(['P', 'A', 'N', 'E', 'ED', 'D']),
  effective_dismissal_time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a time')
    .nullable()
    .optional(),
});
