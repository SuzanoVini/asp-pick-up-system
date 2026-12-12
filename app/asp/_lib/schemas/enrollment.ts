import { z } from 'zod';
import { isoDateSchema } from './route-management-schemas';

const dayOfWeek = z.enum(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);

export const enrollmentStatusEnum = z.enum(['pending', 'active', 'cancelled']);

export const createEnrollmentSchema = z
  .object({
    student_id: z.guid(),
    start_date: isoDateSchema,
    end_date: isoDateSchema.nullable().optional(),
    contract_days: z.array(dayOfWeek).min(1).max(5),
    drop_off_days: z.array(dayOfWeek).default([]),
    status: enrollmentStatusEnum.default('pending'),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .refine(
    (data) => {
      if (data.end_date && data.start_date) {
        return data.end_date >= data.start_date;
      }
      return true;
    },
    { message: 'End date must be on or after start date', path: ['end_date'] }
  );

export const updateEnrollmentSchema = z
  .object({
    start_date: isoDateSchema.optional(),
    end_date: isoDateSchema.nullable().optional(),
    contract_days: z.array(dayOfWeek).min(1).max(5).optional(),
    drop_off_days: z.array(dayOfWeek).optional(),
    status: enrollmentStatusEnum.optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .refine(
    (data) => {
      if (data.end_date && data.start_date) {
        return data.end_date >= data.start_date;
      }
      return true;
    },
    { message: 'End date must be on or after start date', path: ['end_date'] }
  );

export type CreateEnrollmentInput = z.infer<typeof createEnrollmentSchema>;
export type UpdateEnrollmentInput = z.infer<typeof updateEnrollmentSchema>;
