import { computeAttendance } from '../compute-attendance';
import type {
  AttendanceInput,
  AttendanceResult,
  CalendarRule,
  Enrollment,
  ManualOverride,
  School,
  Student,
} from '../types';

// The week of Monday 2026-10-05, a full school week.
export const MON = '2026-10-05';
export const TUE = '2026-10-06';
export const WED = '2026-10-07';
export const FRI = '2026-10-09';
export const SAT = '2026-10-10';
export const NEXT_MON = '2026-10-12';
export const NEXT_WED = '2026-10-14';

const ids = { student: 'student-1', school: 'school-1' };

export interface Scenario {
  date: string;
  student?: Partial<Student>;
  enrollment?: Partial<Enrollment> | null;
  school?: Partial<School>;
  rules?: Partial<CalendarRule>[];
  override?: Partial<ManualOverride>;
  settings?: Partial<AttendanceInput['settings']>;
}

/** A rule for the test child, all of October, every day unless the scenario says otherwise. */
function makeRule(rule: Partial<CalendarRule>, index: number): CalendarRule {
  return {
    id: `rule-${index + 1}`,
    ruleType: 'Student Temporary Absence',
    targetType: 'student',
    targetStudentId: ids.student,
    targetSchoolId: ids.school,
    startDate: '2026-10-01',
    endDate: '2026-10-31',
    daysOfWeek: null,
    switchFromTo: null,
    startWeek: null,
    earlyDismissalTime: null,
    isActive: true,
    ...rule,
  };
}

/** One active child, scheduled Monday to Friday, aged 11. */
export function makeInput(scenario: Scenario): AttendanceInput {
  const student: Student = {
    id: ids.student,
    name: 'Student Alpha',
    schoolId: ids.school,
    dateOfBirth: '2015-06-01',
    dismissalTime: null,
    earlyDismissalTime: null,
    firstPickupDate: null,
    status: 'active',
    ...scenario.student,
  };
  const enrollment: Enrollment = {
    id: 'enrollment-1',
    studentId: ids.student,
    startDate: '2026-01-01',
    endDate: null,
    contractDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    dropOffDays: [],
    status: 'active',
    ...scenario.enrollment,
  };
  const school: School = {
    id: ids.school,
    name: 'Example School',
    standardDismissalTime: '15:00',
    earlyDismissalTime: '14:00',
    weekdayDismissalTimes: {},
    ...scenario.school,
  };
  return {
    date: scenario.date,
    students: [student],
    enrollments: scenario.enrollment === null ? [] : [enrollment],
    rules: (scenario.rules ?? []).map(makeRule),
    schools: [school],
    settings: {
      defaultDismissalTime: '15:00',
      defaultEarlyDismissalTime: '14:00',
      boosterAge: 9,
      specialTimeWins: 'school',
      ...scenario.settings,
    },
    overrides: scenario.override
      ? [{ studentId: ids.student, status: 'P', dismissalTime: null, ...scenario.override }]
      : [],
  };
}

export function attend(scenario: Scenario): AttendanceResult {
  const [result] = computeAttendance(makeInput(scenario));
  if (!result) {
    throw new Error('The child is missing from the results');
  }
  return result;
}

export function statusOf(scenario: Scenario) {
  return attend(scenario).status;
}
