import { z } from 'zod';

/** The tab a setting belongs to. */
export type SettingScope = 'app' | 'attendance' | 'schools';

export type SettingInput =
  | { type: 'text' | 'time' }
  | { type: 'number'; min: number; max: number }
  | { type: 'select'; options: readonly { value: string; label: string }[] };

interface SettingDefinition<T> {
  /** Where it is stored in asp_settings. */
  key: string;
  scope: SettingScope;
  label: string;
  help?: string;
  input: SettingInput;
  schema: z.ZodType<T>;
  fallback: T;
}

function define<T>(definition: SettingDefinition<T>) {
  return definition;
}

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a time');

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

export function settingsIn(scope: SettingScope) {
  return ENTRIES.filter(([, definition]) => definition.scope === scope);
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

/** Checks a tab's form. Returns the values to store by key, or the errors by setting. */
export function validateSettings(scope: SettingScope, form: Record<string, unknown>) {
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
