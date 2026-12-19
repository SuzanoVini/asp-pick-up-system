import { z } from 'zod';
import type { RuleType } from '@/asp/_lib/engine/types';
import { RULE_TYPES } from '@/asp/_lib/schemas/calendar-rule';
import { define, type SettingDefinition, type SettingScope } from './define';
import { EXPORT_SETTINGS } from './export-settings';
import { STUDENT_SETTINGS } from './student-settings';

export type { SettingInput, SettingScope } from './define';
export { BLOCKABLE_WARNINGS, EXPORT_COLUMNS, type ExportColumn } from './export-settings';

export const DAILY_LIST_COLUMNS = [
  'Responsible',
  'Address',
  'Pickup time',
  'Home drop-off',
  'Booster',
] as const;

export const DASHBOARD_CARDS = [
  'Schools served',
  'Present',
  'Absent',
  'Drop-off',
  'Total expected',
  'To seat',
] as const;

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a time');

/** A blank name means the original one. */
function withoutBlanks(names: unknown): unknown {
  return names && typeof names === 'object'
    ? Object.fromEntries(Object.entries(names).filter(([, name]) => String(name).trim()))
    : names;
}

const TIME_ZONES = [
  { value: 'America/Vancouver', label: 'Pacific (Vancouver)' },
  { value: 'America/Edmonton', label: 'Mountain (Edmonton)' },
  { value: 'America/Chicago', label: 'Central (Chicago)' },
  { value: 'America/Toronto', label: 'Eastern (Toronto)' },
  { value: 'America/Halifax', label: 'Atlantic (Halifax)' },
  { value: 'America/Los_Angeles', label: 'Pacific (Los Angeles)' },
  { value: 'America/Denver', label: 'Mountain (Denver)' },
  { value: 'America/New_York', label: 'Eastern (New York)' },
];

/** Everything the owner can change. Forms, checks and defaults all come from this list. */
export const SETTINGS = {
  appName: define({
    key: 'app_name',
    scope: 'app',
    label: 'Program name',
    input: { type: 'text' },
    schema: z.string().trim().min(1, 'Enter a name').max(100),
    fallback: 'ASP Manager',
  }),
  timezone: define({
    key: 'timezone',
    scope: 'app',
    label: 'Time zone',
    input: { type: 'select', options: TIME_ZONES },
    schema: z.string().refine((zone) => TIME_ZONES.some((option) => option.value === zone)),
    fallback: 'America/Vancouver',
  }),
  defaultDismissalTime: define({
    key: 'default_dismissal_time',
    scope: 'attendance',
    label: 'Normal dismissal time',
    help: 'Used when neither the child nor the school has one.',
    input: { type: 'time' },
    schema: time,
    fallback: '15:00',
  }),
  defaultEarlyDismissalTime: define({
    key: 'default_early_dismissal_time',
    scope: 'attendance',
    label: 'Early dismissal time',
    help: 'Used when neither the rule, the child nor the school has one.',
    input: { type: 'time' },
    schema: time,
    fallback: '14:00',
  }),
  plainTime: define({
    key: 'plain_time',
    scope: 'attendance',
    label: 'Usual pickup time',
    help: 'Any other time is highlighted in yellow on the daily list.',
    input: { type: 'time' },
    schema: time,
    fallback: '15:00',
  }),
  boosterAge: define({
    key: 'booster_age',
    scope: 'attendance',
    label: 'Booster age',
    help: 'Children younger than this need a booster.',
    input: { type: 'number', min: 1, max: 18 },
    schema: z.coerce.number().int().min(1).max(18),
    fallback: 9,
  }),
  dailyListColumns: define<(typeof DAILY_LIST_COLUMNS)[number][]>({
    key: 'daily_list_columns',
    scope: 'attendance',
    label: 'Columns on Kids & Schools',
    input: { type: 'checkboxes', items: DAILY_LIST_COLUMNS },
    schema: z.array(z.enum(DAILY_LIST_COLUMNS)),
    fallback: [...DAILY_LIST_COLUMNS],
  }),
  dashboardCards: define<(typeof DASHBOARD_CARDS)[number][]>({
    key: 'dashboard_cards',
    scope: 'dashboard',
    label: 'Cards to show',
    input: { type: 'checkboxes', items: DASHBOARD_CARDS },
    schema: z.array(z.enum(DASHBOARD_CARDS)),
    fallback: [...DASHBOARD_CARDS],
  }),
  newDayStartsWith: define<'last_week' | 'empty'>({
    key: 'new_day_starts_with',
    scope: 'routes',
    label: 'A new day starts with',
    input: {
      type: 'select',
      options: [
        { value: 'last_week', label: "That weekday's last route" },
        { value: 'empty', label: 'Empty trips' },
      ],
    },
    schema: z.enum(['last_week', 'empty']),
    fallback: 'last_week',
  }),
  tripLabels: define({
    key: 'trip_labels',
    scope: 'routes',
    label: 'Names for trips',
    help: "Used in order when a vehicle makes several trips. Separate with commas. A trip's own name wins.",
    input: { type: 'text' },
    schema: z.string().trim().max(200),
    fallback: '1st Group, 2nd Group, 3rd Group',
  }),
  otherStaffRoles: define({
    key: 'other_staff_roles',
    scope: 'staff',
    label: 'Other roles',
    help: 'Separate with commas. Driver and helper are always offered.',
    input: { type: 'text' },
    schema: z.string().trim().max(200),
    fallback: '',
  }),
  ...EXPORT_SETTINGS,
  ...STUDENT_SETTINGS,
  expiredRulesShownFor: define({
    key: 'expired_rules_shown_for',
    scope: 'rules',
    label: 'Days an ended rule stays in the list',
    help: 'After that it moves to Ended.',
    input: { type: 'number', min: 0, max: 365 },
    schema: z.coerce.number().int().min(0).max(365),
    fallback: 7,
  }),
  ruleTypesOffered: define<RuleType[]>({
    key: 'rule_types_offered',
    scope: 'rules',
    label: 'Rule types to choose from',
    help: 'Rules already saved keep working.',
    input: { type: 'checkboxes', items: RULE_TYPES },
    schema: z.array(z.enum(RULE_TYPES)).min(1, 'Keep at least one'),
    fallback: [...RULE_TYPES],
  }),
  ruleTypeNames: define<Partial<Record<RuleType, string>>>({
    key: 'rule_type_names',
    scope: 'rules',
    label: 'Rule type names',
    help: 'Changes only what is shown.',
    input: { type: 'names', items: RULE_TYPES },
    schema: z.preprocess(
      withoutBlanks,
      z.partialRecord(z.enum(RULE_TYPES), z.string().trim().max(100))
    ),
    fallback: {},
  }),
  waitlistReplyDays: define({
    key: 'waitlist_reply_days',
    scope: 'waitlist',
    label: 'Days a family has to answer an offer',
    help: 'Offers past their date are marked Overdue.',
    input: { type: 'number', min: 1, max: 60 },
    schema: z.coerce.number().int().min(1).max(60),
    fallback: 7,
  }),
  waitlistOrder: define<'added' | 'siblings_first'>({
    key: 'waitlist_order',
    scope: 'waitlist',
    label: 'Queue order',
    input: {
      type: 'select',
      options: [
        { value: 'added', label: 'The order families were added' },
        { value: 'siblings_first', label: 'Families with a child already enrolled first' },
      ],
    },
    schema: z.enum(['added', 'siblings_first']),
    fallback: 'added',
  }),
  specialTimeWins: define<'school' | 'student'>({
    key: 'special_time_wins',
    scope: 'schools',
    label: "When a school's special weekday time and a child's own time differ, use",
    input: {
      type: 'select',
      options: [
        { value: 'school', label: "The school's time" },
        { value: 'student', label: "The child's own time" },
      ],
    },
    schema: z.enum(['school', 'student']),
    fallback: 'school',
  }),
};

export type SettingName = keyof typeof SETTINGS;
export type Settings = { [Name in SettingName]: (typeof SETTINGS)[Name]['fallback'] };

const ENTRIES = Object.entries(SETTINGS) as [SettingName, SettingDefinition<unknown>][];

export function settingsIn(scope: SettingScope | readonly SettingScope[]) {
  const scopes: readonly SettingScope[] = typeof scope === 'string' ? [scope] : scope;
  return ENTRIES.filter(([, definition]) => scopes.includes(definition.scope));
}

/** Saved values, with the default wherever one is missing or invalid. */
export function parseSettings(rows: readonly { key: string; value: unknown }[]): Settings {
  const saved = new Map(rows.map((row) => [row.key, row.value]));
  const values = ENTRIES.map(([name, definition]) => {
    const parsed = definition.schema.safeParse(saved.get(definition.key));
    return [name, parsed.success ? parsed.data : definition.fallback];
  });
  return Object.fromEntries(values) as Settings;
}

/** Settings whose saved value cannot be used. */
export function findInvalidSettings(rows: readonly { key: string; value: unknown }[]) {
  const saved = new Map(rows.map((row) => [row.key, row.value]));
  return ENTRIES.filter(
    ([, { key, schema }]) => saved.has(key) && !schema.safeParse(saved.get(key)).success
  ).map(([name]) => name);
}

/** Checks a tab's form. Returns the values to store by key, or the errors by setting. */
export function validateSettings(
  scope: SettingScope | readonly SettingScope[],
  form: Record<string, unknown>
) {
  const values: Record<string, unknown> = {};
  const errors: Record<string, string[]> = {};
  for (const [name, definition] of settingsIn(scope)) {
    if (!(name in form)) {
      continue;
    }
    const parsed = definition.schema.safeParse(form[name]);
    if (parsed.success) {
      values[definition.key] = parsed.data;
    } else {
      errors[name] = parsed.error.issues.map((issue) => issue.message);
    }
  }
  return Object.keys(errors).length > 0 ? { errors } : { values };
}
