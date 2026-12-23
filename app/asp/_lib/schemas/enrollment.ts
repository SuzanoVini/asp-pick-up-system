import { z } from 'zod';
import { isoDateSchema } from './route-management-schemas';

const dayOfWeek = z.enum(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
const optionalTime = z.preprocess(
  (value) => value || null,
  z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d(:\d{2})?$/, 'Enter a time')
    .nullable()
);

const fields = z.object({
  start_date: isoDateSchema,
  /** Blank means the last day of the school year. */
  end_date: isoDateSchema.nullable().optional(),
  contract_days: z.array(dayOfWeek).min(1).max(5),
  drop_off_days: z.array(dayOfWeek),
  status: z.enum(['pending', 'active', 'cancelled']),
  school_id: z.guid('Choose a school'),
  dismissal_time: optionalTime,
  early_dismissal_time: optionalTime,
  first_pickup_date: isoDateSchema.nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

const endsAfterStart = (data: {
  start_date?: string | undefined;
  end_date?: string | null | undefined;
}) => !(data.end_date && data.start_date) || data.end_date >= data.start_date;
const endsAfterStartError = {
  message: 'End date must be on or after start date',
  path: ['end_date'],
};

export const createEnrollmentSchema = fields
  .partial({ school_id: true, dismissal_time: true, early_dismissal_time: true })
  .extend({
    student_id: z.guid(),
    drop_off_days: fields.shape.drop_off_days.default([]),
    status: fields.shape.status.default('active'),
  })
  .refine(endsAfterStart, endsAfterStartError);

export const updateEnrollmentSchema = fields
  .partial()
  .extend({
    /** The first day of the change. Blank corrects the whole period. */
    change_from: isoDateSchema.nullable().optional(),
  })
  .refine(endsAfterStart, endsAfterStartError);
