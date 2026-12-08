import type {
  CalendarRule,
  DayOfWeek,
  Enrollment,
  ManualOverride,
  School,
  Student,
} from '@/lib/engine/types';

export interface StudentRow {
  id: string;
  name: string;
  school_id: string | null;
  date_of_birth: string | null;
  drop_off_only: boolean | null;
  dismissal_time: string | null;
  early_dismissal_time: string | null;
  status: Student['status'];
}

export interface EnrollmentRow {
  id: string;
  student_id: string;
  start_date: string;
  end_date: string | null;
  contract_days: DayOfWeek[] | null;
  status: Enrollment['status'];
}

export interface RuleRow {
  id: string;
  rule_type: CalendarRule['ruleType'];
  target_type: CalendarRule['targetType'];
  target_student_id: string | null;
  target_school_id: string | null;
  target_name: string | null;
  start_date: string;
  end_date: string;
  days_of_week: DayOfWeek[] | null;
  switch_from_to: string | null;
  start_week: CalendarRule['startWeek'];
  early_dismissal_time: string | null;
  is_active: boolean;
}

export interface SchoolRow {
  id: string;
  name: string;
  standard_dismissal_time: string | null;
  early_dismissal_time: string | null;
}

export interface OverrideRow {
  student_id: string;
  status: ManualOverride['status'];
  effective_dismissal_time: string | null;
}

export function toStudent(row: StudentRow): Student {
  return {
    id: row.id,
    name: row.name,
    schoolId: row.school_id ?? '',
    dateOfBirth: row.date_of_birth,
    dropOffOnly: row.drop_off_only ?? false,
    dismissalTime: row.dismissal_time,
    earlyDismissalTime: row.early_dismissal_time,
    status: row.status,
  };
}

export function toEnrollment(row: EnrollmentRow): Enrollment {
  return {
    id: row.id,
    studentId: row.student_id,
    startDate: row.start_date,
    endDate: row.end_date,
    contractDays: row.contract_days ?? [],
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
    daysOfWeek: row.days_of_week,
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
    standardDismissalTime: row.standard_dismissal_time ?? '15:00',
    earlyDismissalTime: row.early_dismissal_time ?? '14:00',
  };
}

export function toOverride(row: OverrideRow): ManualOverride {
  return {
    studentId: row.student_id,
    status: row.status,
    effectiveDismissalTime: row.effective_dismissal_time,
  };
}
