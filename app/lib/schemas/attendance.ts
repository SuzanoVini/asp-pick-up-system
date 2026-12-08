import { z } from 'zod';
import { isoDateSchema } from './route-management-schemas';

export const attendanceStatusEnum = z.enum(['P', 'A', 'N', 'E', 'ED', 'D']);

export const manualOverrideSchema = z.object({
  student_id: z.guid(),
  date: isoDateSchema,
  status: attendanceStatusEnum,
  effective_dismissal_time: z.string().nullable().optional(),
});

export type ManualOverrideInput = z.infer<typeof manualOverrideSchema>;
