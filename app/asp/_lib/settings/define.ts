import type { z } from 'zod';

/** The tab a setting belongs to. */
export type SettingScope =
  | 'app'
  | 'attendance'
  | 'dashboard'
  | 'export'
  | 'routes'
  | 'rules'
  | 'schools'
  | 'students'
  | 'staff'
  | 'waitlist';

export type SettingInput =
  | { type: 'text' | 'time' | 'date' }
  | { type: 'number'; min: number; max: number }
  | { type: 'select'; options: readonly { value: string; label: string }[] }
  | { type: 'checkboxes'; items: readonly string[] }
  | { type: 'names'; items: readonly string[] };

export interface SettingDefinition<T> {
  /** Where it is stored in asp_settings. */
  key: string;
  scope: SettingScope;
  label: string;
  help?: string;
  input: SettingInput;
  schema: z.ZodType<T>;
  fallback: T;
}

export function define<T>(definition: SettingDefinition<T>) {
  return definition;
}
