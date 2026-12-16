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
  School,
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

/**
 * Whether the school's own time for this weekday is before its usual one: an early dismissal every
 * week, set on the school ("Days with a different time"). A later weekday time is not early.
 */
export function finishesEarlyOn(
  school: School | undefined,
  date: string,
  defaultTime: string
): boolean {
  const weekday = weekdayOf(date);
  const special = weekday ? school?.weekdayDismissalTimes[weekday] : undefined;
  const usual = school?.standardDismissalTime ?? defaultTime;
  return Boolean(special) && (special ?? '').slice(0, 5) < usual.slice(0, 5);
}

/** The school's early weekday, unless the child's own time wins over the school's that day. */
function isEarlyForChild(
  student: Student,
  school: School | undefined,
  date: string,
  settings: AttendanceInput['settings']
): boolean {
  const ownTimeWins = settings.specialTimeWins === 'student' && student.dismissalTime !== null;
  return !ownTimeWins && finishesEarlyOn(school, date, settings.defaultDismissalTime);
}

/** Closures and absences beat early dismissal, and neither affects a child who is not coming. */
function automaticStatus(
  normal: AttendanceStatus,
  rules: MatchingRules,
  finishesEarly: boolean
): Outcome {
  const planned = plannedStatus(normal, rules);
  if (planned.status === 'N' || planned.status === 'A') {
    return planned;
  }
  if (rules.absences.length > 0) {
    // An extra day the child will not use is simply not a pick-up day again.
    const status = planned.status === 'E' ? 'N' : 'A';
    return { status, rules: [...planned.rules, ...rules.absences] };
  }
  // A drop-off-only child has no school pickup to move earlier.
  if (rules.earlyDismissals.length > 0 && planned.status !== 'D') {
    return { status: 'ED', rules: [...planned.rules, ...rules.earlyDismissals] };
  }
  // The school's own weekday that finishes before its usual time, every week.
  if (finishesEarly && planned.status !== 'D') {
    return { status: 'ED', rules: planned.rules };
  }
  return planned;
}

/** A hand-set extra pick-up is cancelled, like any other, by a closure or absence that day. */
function manualOutcome(override: ManualOverride, rules: MatchingRules): Outcome {
  if (override.status === 'E' && rules.absences.length > 0) {
    return { status: 'N', rules: rules.absences };
  }
  return { status: override.status, rules: [] };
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
  const normal = reason ? 'N' : normalStatus(enrollment, date);
  const scheduled = plannedStatus(normal, rules).status;
  // Nothing set by hand applies outside the program, nor a status the day does not allow (saved
  // before the rules, or before the schedule changed).
  const saved = reason ? undefined : input.overrides.find((item) => item.studentId === student.id);
  const override = saved && allowedStatuses(scheduled).includes(saved.status) ? saved : undefined;

  const school = input.schools.find((item) => item.id === student.schoolId);
  const finishesEarly = isEarlyForChild(student, school, date, settings);
  const manualTime = override?.dismissalTime ?? null;
  const outcome: Outcome = override
    ? manualOutcome(override, rules)
    : automaticStatus(normal, rules, finishesEarly);

  return {
    studentId: student.id,
    status: outcome.status,
    dismissalTime: resolveDismissalTime({
      date,
      status: outcome.status,
      student,
      school,
      settings,
      earlyDismissals: rules.earlyDismissals,
      // Only the school's own early day; an early dismissal set by hand keeps the early time.
      finishesEarly: finishesEarly && !override,
      manualTime,
    }),
    needsBooster:
      student.dateOfBirth !== null && ageOn(student.dateOfBirth, date) < settings.boosterAge,
    appliedRules: outcome.rules.map((rule) => rule.id),
    reason,
    warnings: manualWarnings(override, rules),
    isManualOverride: override !== undefined,
    savedOverride: saved ?? null,
    scheduledStatus: scheduled,
    manualTime,
  };
}

const ALL_STATUSES: AttendanceStatus[] = ['P', 'A', 'N', 'E', 'ED', 'D'];

/**
 * What a child's status may be set to by hand, from the day's schedule. An extra pick-up only ever
 * stands in for a non-attending day, and is only ever undone back to one.
 */
export function allowedStatuses(scheduled: AttendanceStatus): AttendanceStatus[] {
  if (scheduled === 'N' || scheduled === 'E') {
    return ['N', 'E'];
  }
  // A day switched away is not a scheduled day: it can only follow the schedule.
  if (scheduled === 'A') {
    return [];
  }
  return ALL_STATUSES.filter((status) => status !== 'E');
}

/** Absent (A) is for a day the child is scheduled: picked up (P) or dropped off (D). */
export function canMarkAbsent(scheduled: AttendanceStatus): boolean {
  return scheduled === 'P' || scheduled === 'D';
}

/** Every active child's attendance on a date. Calculated fresh; nothing is overwritten. */
export function computeAttendance(input: AttendanceInput): AttendanceResult[] {
  return input.students
    .filter((student) => student.status === 'active')
    .map((student) => computeStudent(input, student));
}
