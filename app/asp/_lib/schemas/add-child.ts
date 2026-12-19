import { z } from 'zod';
import type { OptionalChildField } from '@/asp/_lib/settings/student-settings';
import { WEEKDAYS } from '@/asp/_lib/utils/weekdays';
import { isoDateSchema } from './route-management-schemas';

const text = (max: number) => z.string().trim().max(max);
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? null : value), schema.nullable());

const parent = z.object({
  name: text(500),
  phone: optional(text(50)),
  email: optional(z.string().trim().email('Enter an email').max(500)),
});

const childFields = z.object({
  name: text(500).min(1, 'Enter a name'),
  school_id: z.guid('Choose a school'),
  date_of_birth: optional(isoDateSchema),
  first_pickup_date: optional(isoDateSchema),
  dismissal_time: optional(z.string()),
  early_dismissal_time: optional(z.string()),
  home_address: optional(text(2000)),
  uses_home_drop_off: z.boolean(),
  comments_pickup: optional(text(2000)),
  start_date: isoDateSchema,
  end_date: optional(isoDateSchema),
  contract_days: z.array(z.enum(WEEKDAYS)).min(1, 'Choose at least one day'),
  drop_off_days: z.array(z.enum(WEEKDAYS)),
  parents: z.array(parent).max(2),
});

const endsAfterStart = (child: { start_date: string; end_date: string | null }) =>
  !child.end_date || child.end_date >= child.start_date;
const endsAfterStartError = {
  message: 'End date must be on or after the start date',
  path: ['end_date'],
};

export const addChildSchema = childFields.refine(endsAfterStart, endsAfterStartError);

/** From the waitlist the school may be left empty: the entry's typed new school is used then. */
export const waitlistChildSchema = childFields
  .extend({ school_id: optional(z.guid('Choose a school')) })
  .refine(endsAfterStart, endsAfterStartError);

export type AddChildInput = z.input<typeof addChildSchema>;
export type WaitlistChildInput = z.input<typeof waitlistChildSchema>;
type Child = z.infer<typeof waitlistChildSchema>;

const CHECKS: Record<OptionalChildField, [keyof Child, (child: Child) => boolean]> = {
  'Birth date': ['date_of_birth', (child) => Boolean(child.date_of_birth)],
  'Home address': ['home_address', (child) => Boolean(child.home_address)],
  'Parent phone': ['parents', (child) => Boolean(child.parents[0]?.phone)],
  'Parent email': ['parents', (child) => Boolean(child.parents[0]?.email)],
};

/** The fields the owner made required that are empty, as errors by field. */
export function missingRequired(child: Child, required: readonly OptionalChildField[]) {
  const errors: Record<string, string[]> = {};
  for (const field of required) {
    const [key, isFilled] = CHECKS[field];
    if (!isFilled(child)) {
      errors[key] = [...(errors[key] ?? []), `${field} is required`];
    }
  }
  return Object.keys(errors).length > 0 ? errors : null;
}

/** The first day a new child's schedule can start. */
export function defaultStartDate(today: string, programStart: string): string {
  return programStart > today ? programStart : today;
}
