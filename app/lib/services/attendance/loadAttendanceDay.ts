import type { SupabaseClient } from '@supabase/supabase-js';
import { computeAttendance } from '@/lib/engine/compute-attendance';
import type { AttendanceResult } from '@/lib/engine/types';
import { getSystemSettings } from '@/lib/supabase/settings';
import {
  type EnrollmentRow,
  type OverrideRow,
  type RuleRow,
  type SchoolRow,
  type StudentRow,
  toEnrollment,
  toOverride,
  toRule,
  toSchool,
  toStudent,
} from './rows';

export interface AttendanceDay {
  results: AttendanceResult[];
  students: StudentRow[];
  schools: SchoolRow[];
  rules: RuleRow[];
}

async function rows<T>(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const { data, error } = await query;
  if (error) {
    throw error;
  }
  return (data ?? []) as T[];
}

/** Loads everything that decides attendance on a date and calculates it. */
export async function loadAttendanceDay(
  supabase: SupabaseClient,
  date: string
): Promise<AttendanceDay> {
  const [students, enrollments, rules, schools, overrides, settings] = await Promise.all([
    rows<StudentRow>(supabase.from('asp_students').select('*').eq('status', 'active')),
    rows<EnrollmentRow>(supabase.from('asp_enrollments').select('*').eq('status', 'active')),
    rows<RuleRow>(supabase.from('asp_calendar_rules').select('*').eq('is_active', true)),
    rows<SchoolRow>(supabase.from('asp_schools').select('*')),
    rows<OverrideRow>(
      supabase
        .from('asp_daily_attendance')
        .select('*')
        .eq('date', date)
        .eq('is_manual_override', true)
    ),
    getSystemSettings(supabase),
  ]);

  const results = computeAttendance({
    date: new Date(`${date}T00:00:00`),
    students: students.map(toStudent),
    enrollments: enrollments.map(toEnrollment),
    rules: rules.map(toRule),
    schools: schools.map(toSchool),
    settings,
    existingOverrides: overrides.map(toOverride),
  });

  return { results, students, schools, rules };
}
