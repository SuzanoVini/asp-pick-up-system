import { differenceInYears } from 'date-fns';
import { computeBaseSchedule } from './base-schedule';
import { detectConflicts } from './conflict-detection';
import { applyDaySwitch } from './day-switch';
import { applyDistrictRules } from './district-rules';
import { deriveDropoffAndBooster } from './dropoff-derivation';
import { applyEarlyDismissal } from './early-dismissal';
import { applyExtraPickup } from './extra-pickup';
import { applySchoolRules } from './school-rules';
import { applyStudentRules } from './student-rules';
import type { AttendanceInput, AttendanceResult, IntermediateStatus } from './types';

function resolveOverrides(
  { date, students, existingOverrides }: AttendanceInput,
  base: IntermediateStatus[]
): AttendanceResult[] {
  const scheduledIds = new Set(base.map((status) => status.studentId));
  const birthDates = new Map(students.map((student) => [student.id, student.dateOfBirth]));
  return existingOverrides
    .filter((override) => scheduledIds.has(override.studentId))
    .map((override) => {
      const birthDate = birthDates.get(override.studentId);
      return {
        studentId: override.studentId,
        status: override.status,
        effectiveDismissalTime: override.effectiveDismissalTime,
        needsBooster:
          birthDate != null && differenceInYears(date, new Date(`${birthDate}T00:00:00`)) < 9,
        appliedRules: [],
        conflicts: [],
        isManualOverride: true,
      };
    });
}

export function computeAttendance(input: AttendanceInput): AttendanceResult[] {
  const { date, students, enrollments, rules, schools, settings } = input;

  // Step 1: Base schedule
  const base = computeBaseSchedule(date, students, enrollments);

  const overrideResults = resolveOverrides(input, base);
  const overriddenIds = new Set(overrideResults.map((result) => result.studentId));

  // Filter out overridden students from pipeline
  let statuses = base.filter((s) => !overriddenIds.has(s.studentId));

  // Step 2: District rules
  statuses = applyDistrictRules(date, statuses, rules);

  // Step 3: School rules
  statuses = applySchoolRules(date, statuses, rules, students);

  // Step 4: Student rules (absence + alternating week)
  statuses = applyStudentRules(date, statuses, rules);

  // Step 5: Early dismissal
  statuses = applyEarlyDismissal(date, statuses, rules, { students, schools, settings });

  // Step 6: Day switch
  statuses = applyDaySwitch(date, statuses, rules);

  // Step 7: Extra pickup
  statuses = applyExtraPickup(date, statuses, rules);

  // Step 8: Conflict detection
  const studentMeta = students.map((s) => ({ id: s.id, schoolId: s.schoolId }));
  const { resolved, conflicts } = detectConflicts(date, statuses, rules, studentMeta);

  // Steps 9 + 10: ED time is already resolved in step 5. Drop-off derivation + booster.
  const results = deriveDropoffAndBooster(date, resolved, students, conflicts);

  return [...results, ...overrideResults];
}
