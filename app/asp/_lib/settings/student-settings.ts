import { z } from 'zod';
import { WEEKDAYS } from '@/asp/_lib/utils/weekdays';
import { define } from './define';

export const OPTIONAL_CHILD_FIELDS = [
  'Birth date',
  'Home address',
  'Parent phone',
  'Parent email',
] as const;
export type OptionalChildField = (typeof OPTIONAL_CHILD_FIELDS)[number];

/** What a new child's form starts with, and what it must have. */
export const STUDENT_SETTINGS = {
  usualDays: define<(typeof WEEKDAYS)[number][]>({
    key: 'usual_days',
    scope: 'students',
    label: "A new child's usual days",
    input: { type: 'checkboxes', items: WEEKDAYS },
    schema: z.array(z.enum(WEEKDAYS)),
    fallback: [...WEEKDAYS],
  }),
  requiredChildFields: define<OptionalChildField[]>({
    key: 'required_child_fields',
    scope: 'students',
    label: 'Also required for a new child',
    input: { type: 'checkboxes', items: OPTIONAL_CHILD_FIELDS },
    schema: z.array(z.enum(OPTIONAL_CHILD_FIELDS)),
    fallback: ['Birth date'],
  }),
  highSchoolAge: define<number>({
    key: 'high_school_age',
    scope: 'students',
    label: 'Age a child may start high school',
    help: 'Renewals say so for a child who turns this age in the calendar year the school year starts.',
    input: { type: 'number', min: 10, max: 18 },
    schema: z.coerce.number().int().min(10).max(18),
    fallback: 13,
  }),
};
