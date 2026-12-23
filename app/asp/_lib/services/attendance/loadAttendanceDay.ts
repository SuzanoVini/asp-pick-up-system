import { computeAttendance } from '@/asp/_lib/engine/compute-attendance';
import type { AttendanceResult, ManualOverride } from '@/asp/_lib/engine/types';
import type { Settings } from '@/asp/_lib/settings/definitions';
import { getManualOverrides } from '@/asp/_lib/supabase/attendance';
import { getCalendarRules } from '@/asp/_lib/supabase/calendar-rules';
import type { Db } from '@/asp/_lib/supabase/db';
import { getEnrollments } from '@/asp/_lib/supabase/enrollments';
import { getSchoolYears, getYearSchools } from '@/asp/_lib/supabase/school-years';
import { getSchools } from '@/asp/_lib/supabase/schools';
import { getSystemSettings } from '@/asp/_lib/supabase/settings';
import { getStudents } from '@/asp/_lib/supabase/students';
import { rowsOn } from './on-date';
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

/**
 * Everything that decides attendance, apart from the date and what was set by hand: `on` gives the
 * children, schools and calculation input as they are on a date.
 */
export async function loadAttendanceInput(supabase: Db, knownSettings?: Settings) {
  const [students, enrollments, rules, schools, years, yearSchools, settings] = await Promise.all([
    getStudents(supabase),
    getEnrollments(supabase, { status: 'active' }),
    getCalendarRules(supabase, { isActive: true }),
    getSchools(supabase),
    getSchoolYears(supabase),
    getYearSchools(supabase),
    knownSettings ?? getSystemSettings(supabase),
  ]);
  const shared = { enrollments: enrollments.map(toEnrollment), rules: rules.map(toRule), settings };
  return {
    settings,
    rules,
    calendarRules: shared.rules,
    on: (date: string) => {
      const rows = rowsOn({ students, enrollments, schools, years, yearSchools }, date);
      const input = {
        ...shared,
        students: rows.students.map(toStudent),
        schools: rows.schools.map(toSchool),
      };
      return { rows, input };
    },
  };
}

/** Calculates attendance on a date, optionally as if one child's manual status had changed. */
export async function loadAttendanceDay(
  supabase: Db,
  date: string,
  change?: { studentId: string; manual: Omit<ManualOverride, 'studentId'> | null },
  knownSettings?: Settings
): Promise<AttendanceDay> {
  const [{ settings, rules, on }, saved] = await Promise.all([
    loadAttendanceInput(supabase, knownSettings),
    getManualOverrides(supabase, date),
  ]);
  const overrides = saved.map(toOverride).filter((item) => item.studentId !== change?.studentId);
  if (change?.manual) {
    overrides.push({ studentId: change.studentId, ...change.manual });
  }
  const { rows, input } = on(date);
  return { results: computeAttendance({ ...input, date, overrides }), ...rows, rules, settings };
}
