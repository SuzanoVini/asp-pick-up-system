import type {
  CalendarRule,
  DayOfWeek,
  Enrollment,
  ManualOverride,
  School,
  Student,
} from '@/asp/_lib/engine/types';
import type { Row } from '@/asp/_lib/supabase/types';

export type StudentRow = Row<'asp_students'>;
export type SchoolRow = Row<'asp_schools'>;
export type RuleRow = Row<'asp_calendar_rules'>;
type EnrollmentRow = Row<'asp_enrollments'>;
type OverrideRow = Row<'asp_daily_attendance'>;

export function toStudent(row: StudentRow): Student {
  return {
    id: row.id,
    name: row.name,
    schoolId: row.school_id ?? '',
    dateOfBirth: row.date_of_birth,
    dismissalTime: row.dismissal_time,
    earlyDismissalTime: row.early_dismissal_time,
    firstPickupDate: row.first_pickup_date,
    status: row.status,
  };
}

export function toEnrollment(row: EnrollmentRow): Enrollment {
  return {
    id: row.id,
    studentId: row.student_id,
    startDate: row.start_date,
    endDate: row.end_date,
    contractDays: row.contract_days as DayOfWeek[],
    dropOffDays: row.drop_off_days as DayOfWeek[],
    status: row.status,
  };
}

export function toRule(row: RuleRow): CalendarRule {
  return {
    id: row.id,
    ruleType: row.rule_type,
    targetType: row.target_type,
    targetStudentId: row.target_student_id,
    targetSchoolId: row.target_school_id,
    startDate: row.start_date,
    endDate: row.end_date,
    daysOfWeek: row.days_of_week as DayOfWeek[] | null,
    switchFromTo: row.switch_from_to,
    startWeek: row.start_week,
    earlyDismissalTime: row.early_dismissal_time,
    isActive: row.is_active,
  };
}

export function toSchool(row: SchoolRow): School {
  return {
    id: row.id,
    name: row.name,
    standardDismissalTime: row.standard_dismissal_time,
    earlyDismissalTime: row.early_dismissal_time,
    weekdayDismissalTimes: row.weekday_dismissal_times as School['weekdayDismissalTimes'],
  };
}

export function toOverride(row: OverrideRow): ManualOverride {
  return {
    studentId: row.student_id,
    status: row.status,
    dismissalTime: row.effective_dismissal_time,
  };
}
