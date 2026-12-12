import { ageOn, weekdayOf } from '@/asp/_lib/utils/dates';
import { resolveDismissalTime } from './dismissal-time';
import { type MatchingRules, matchRules } from './rules';
import type {
  AttendanceInput,
  AttendanceResult,
  AttendanceStatus,
  CalendarRule,
  Enrollment,
  ManualOverride,
  Student,
} from './types';

interface Outcome {
  status: AttendanceStatus;
  rules: CalendarRule[];
}

function findEnrollment({ enrollments, date }: AttendanceInput, studentId: string) {
  return enrollments.find(
    (item) =>
      item.studentId === studentId &&
      item.status === 'active' &&
      item.startDate <= date &&
      (item.endDate === null || item.endDate >= date)
  );
}

/** Why the program does not cover this child on this date, or null when it does. */
function outsideProgram(
  student: Student,
  enrollment: Enrollment | undefined,
  date: string
): string | null {
  if (!weekdayOf(date)) {
    return 'Weekend';
  }
  if (student.firstPickupDate && date < student.firstPickupDate) {
    return `Starts ${student.firstPickupDate}`;
  }
  return enrollment ? null : 'No schedule for this date';
}

function normalStatus(enrollment: Enrollment | undefined, date: string): AttendanceStatus {
  const weekday = weekdayOf(date);
  if (!weekday || !enrollment?.contractDays.includes(weekday)) {
    return 'N';
  }
  return enrollment.dropOffDays.includes(weekday) ? 'D' : 'P';
}

/** The normal week, adjusted for switched and extra days. */
function plannedStatus(normal: AttendanceStatus, rules: MatchingRules): Outcome {
  if (normal === 'P' && rules.switchesAway.length > 0) {
    return { status: 'A', rules: rules.switchesAway };
  }
  const added = [...rules.switchesTo, ...rules.extras];
  if (normal === 'N' && added.length > 0) {
    return { status: 'E', rules: added };
  }
  return { status: normal, rules: [] };
}

/** Closures and absences beat early dismissal, and neither affects a child who is not coming. */
function automaticStatus(normal: AttendanceStatus, rules: MatchingRules): Outcome {
  const planned = plannedStatus(normal, rules);
  if (planned.status === 'N' || planned.status === 'A') {
    return planned;
  }
  if (rules.absences.length > 0) {
    return { status: 'A', rules: [...planned.rules, ...rules.absences] };
  }
  // A drop-off-only child has no school pickup to move earlier.
  if (rules.earlyDismissals.length > 0 && planned.status !== 'D') {
    return { status: 'ED', rules: [...planned.rules, ...rules.earlyDismissals] };
  }
  return planned;
}

function manualWarnings(override: ManualOverride | undefined, rules: MatchingRules): string[] {
  if (!override || override.status === 'A' || override.status === 'N') {
    return [];
  }
  return rules.absences.map((rule) => `Marked by hand, but a rule says absent: ${rule.ruleType}`);
}

function computeStudent(input: AttendanceInput, student: Student): AttendanceResult {
  const { date, settings } = input;
  const enrollment = findEnrollment(input, student.id);
  const reason = outsideProgram(student, enrollment, date);
  const rules = matchRules(reason ? [] : input.rules, student, date);
  // Nothing set by hand applies outside the program either.
  const override = reason
    ? undefined
    : input.overrides.find((item) => item.studentId === student.id);

  const manualTime = override?.dismissalTime ?? null;
  const normal = reason ? 'N' : normalStatus(enrollment, date);
  const outcome: Outcome = override
    ? { status: override.status, rules: [] }
    : automaticStatus(normal, rules);

  return {
    studentId: student.id,
    status: outcome.status,
    dismissalTime: resolveDismissalTime({
      date,
      status: outcome.status,
      student,
      school: input.schools.find((school) => school.id === student.schoolId),
      settings,
      earlyDismissals: rules.earlyDismissals,
      manualTime,
    }),
    needsBooster:
      student.dateOfBirth !== null && ageOn(student.dateOfBirth, date) < settings.boosterAge,
    appliedRules: outcome.rules.map((rule) => rule.id),
    reason,
    warnings: manualWarnings(override, rules),
    isManualOverride: override !== undefined,
    manualTime,
  };
}

/** Every active child's attendance on a date. Calculated fresh; nothing is overwritten. */
export function computeAttendance(input: AttendanceInput): AttendanceResult[] {
  return input.students
    .filter((student) => student.status === 'active')
    .map((student) => computeStudent(input, student));
}
