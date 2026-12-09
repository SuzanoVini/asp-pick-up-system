import { z } from 'zod';
import { isoDateSchema } from './route-management-schemas';

export const absenceSchema = z
  .object({
    studentIds: z.array(z.guid()).min(1).max(10),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
  })
  .refine((absence) => absence.endDate >= absence.startDate, {
    message: 'The last day must be on or after the first',
    path: ['endDate'],
  });

export type AbsenceInput = z.infer<typeof absenceSchema>;
