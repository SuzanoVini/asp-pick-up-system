import { computeAttendance } from '@/lib/engine/compute-attendance';
import type { AttendanceResult } from '@/lib/engine/types';
import type { Settings } from '@/lib/settings/definitions';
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
  settings: Settings;
}

/** Everything that decides attendance, apart from the date and what was set by hand. */
export async function loadAttendanceInput(supabase: Db) {
  const [students, enrollments, rules, schools, settings] = await Promise.all([
    getStudents(supabase, { status: 'active' }),
    getEnrollments(supabase, { status: 'active' }),
    getCalendarRules(supabase, { isActive: true }),
    getSchools(supabase),
    getSystemSettings(supabase),
  ]);
  return {
    rows: { students, rules, schools, settings },
    input: {
      students: students.map(toStudent),
      enrollments: enrollments.map(toEnrollment),
      rules: rules.map(toRule),
      schools: schools.map(toSchool),
      settings,
    },
  };
}

/** Loads everything that decides attendance on a date and calculates it. */
export async function loadAttendanceDay(supabase: Db, date: string): Promise<AttendanceDay> {
  const [{ rows, input }, overrides] = await Promise.all([
    loadAttendanceInput(supabase),
    getManualOverrides(supabase, date),
  ]);
  const results = computeAttendance({ ...input, date, overrides: overrides.map(toOverride) });
  return { results, ...rows };
}
