import { z } from 'zod';
import { parseSwitch } from '@/asp/_lib/engine/rules';
import { isoDateSchema } from './route-management-schemas';

export const RULE_TYPES = [
  'District-Wide Break',
  'District Pro-D Day',
  'School-Specific Holiday',
  'School Pro-D Day',
  'Early Dismissal',
  'Student Temporary Absence',
  'Student Recurring Schedule',
  'Attends Every Other Week',
  'Temporary Day Switch',
  'Extra Pickup Day',
] as const;

/** These move or add one child's days, so a school or everyone makes no sense. */
export const STUDENT_ONLY_TYPES: readonly string[] = ['Temporary Day Switch', 'Extra Pickup Day'];

const optionalId = z.preprocess((value) => value || null, z.guid().nullable());

const fields = z.object({
  rule_type: z.enum(RULE_TYPES),
  target_type: z.enum(['all', 'school', 'student']),
  target_student_id: optionalId,
  target_school_id: optionalId,
  target_name: z.string().trim().max(500).nullable().optional(),
  start_date: isoDateSchema,
  end_date: isoDateSchema,
  days_of_week: z
    .array(z.enum(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']))
    .nullable()
    .optional(),
  switch_from_to: z.string().nullable().optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  start_week: z.enum(['Absent', 'Present']).nullable().optional(),
  early_dismissal_time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d(:\d{2})?$/, 'Enter a time')
    .nullable()
    .optional(),
});

type RuleFields = z.infer<typeof fields>;

/** What each rule still needs before it would do anything, as [field, message]. */
function problems(rule: RuleFields): [keyof RuleFields, string][] {
  const { rule_type: type, target_type: target } = rule;
  const isSwitch = type === 'Temporary Day Switch';
  const checks: [boolean, keyof RuleFields, string][] = [
    [rule.end_date < rule.start_date, 'end_date', 'End date must be on or after start date'],
    [target === 'school' && !rule.target_school_id, 'target_school_id', 'Select a school'],
    [target === 'student' && !rule.target_student_id, 'target_student_id', 'Select a student'],
    [
      STUDENT_ONLY_TYPES.includes(type) && target !== 'student',
      'target_type',
      'This rule is for students',
    ],
    [
      isSwitch && !parseSwitch(rule.switch_from_to ?? null),
      'switch_from_to',
      'Choose two different days',
    ],
    [
      type === 'Attends Every Other Week' && !rule.start_week,
      'start_week',
      'Choose whether the first week is absent or present',
    ],
  ];
  return checks.filter(([failed]) => failed).map(([, field, message]) => [field, message]);
}

/** A complete rule, for both creating and editing. */
export const calendarRuleSchema = fields.superRefine((rule, context) => {
  for (const [field, message] of problems(rule)) {
    context.addIssue({ code: 'custom', path: [field], message });
  }
});

/** More schools or children to give the same rule to: at most a list's worth, each once. */
export const alsoForSchema = z.array(z.guid()).max(200);

type Copyable = {
  target_type: string;
  target_school_id: string | null;
  target_student_id: string | null;
};

/**
 * The same rule for each other school or child, named for it. A rule for everyone already reaches
 * them all, so it has no copies.
 */
export function ruleCopies<T extends Copyable>(
  rule: T,
  others: readonly { id: string; name: string }[]
): (T & { target_name: string })[] {
  if (rule.target_type === 'school') {
    return others
      .filter((school) => school.id !== rule.target_school_id)
      .map((school) => ({ ...rule, target_school_id: school.id, target_name: school.name }));
  }
  if (rule.target_type === 'student') {
    return others
      .filter((child) => child.id !== rule.target_student_id)
      .map((child) => ({ ...rule, target_student_id: child.id, target_name: child.name }));
  }
  return [];
}
