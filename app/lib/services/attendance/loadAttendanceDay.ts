import { computeAttendance } from '@/lib/engine/compute-attendance';
import type { AttendanceResult } from '@/lib/engine/types';
import { getManualOverrides } from '@/lib/supabase/attendance';
import { getCalendarRules } from '@/lib/supabase/calendar-rules';
import type { Db } from '@/lib/supabase/db';
import { getEnrollments } from '@/lib/supabase/enrollments';
import { getSchools } from '@/lib/supabase/schools';
import { getSystemSettings } from '@/lib/supabase/settings';
import { getStudents } from '@/lib/supabase/students';
import {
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

/** Loads everything that decides attendance on a date and calculates it. */
export async function loadAttendanceDay(supabase: Db, date: string): Promise<AttendanceDay> {
  const [students, enrollments, rules, schools, overrides, settings] = await Promise.all([
    getStudents(supabase, { status: 'active' }),
    getEnrollments(supabase, { status: 'active' }),
    getCalendarRules(supabase, { isActive: true }),
    getSchools(supabase),
    getManualOverrides(supabase, date),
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
