import { z } from 'zod';
import { isoDateSchema } from '@/asp/_lib/schemas/route-management-schemas';
import { WEEKDAYS } from '@/asp/_lib/utils/weekdays';
import { define } from './define';

export const OPTIONAL_CHILD_FIELDS = [
  'Birth date',
  'Home address',
  'Parent phone',
  'Parent email',
] as const;
export type OptionalChildField = (typeof OPTIONAL_CHILD_FIELDS)[number];

const optionalDate = z.preprocess((value) => value || '', z.union([z.literal(''), isoDateSchema]));

/** What a new child's form starts with, and what it must have. */
export const STUDENT_SETTINGS = {
  programStart: define({
    key: 'program_start',
    scope: 'students',
    label: 'Program starts',
    help: "A new child's schedule starts here, or today if that is later.",
    input: { type: 'date' },
    schema: optionalDate,
    fallback: '',
  }),
  programEnd: define({
    key: 'program_end',
    scope: 'students',
    label: 'Program ends',
    help: "A new child's schedule ends here.",
    input: { type: 'date' },
    schema: optionalDate,
    fallback: '',
  }),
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
};
