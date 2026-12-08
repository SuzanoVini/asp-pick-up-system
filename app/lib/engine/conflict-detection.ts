import { getDayOfWeek, toIsoDate } from './base-schedule';
import { isRuleActiveForDate } from './rule-utils';
import type { CalendarRule, ConflictInfo, IntermediateStatus } from './types';

type Effect = 'A' | 'ED' | 'E';

const ABSENCE_TYPES = new Set([
  'District-Wide Break',
  'District Pro-D Day',
  'School-Specific Holiday',
  'School Pro-D Day',
  'Student Temporary Absence',
  'Attends Every Other Week',
]);

function targets(rule: CalendarRule, studentId: string, schoolId: string): boolean {
  if (rule.targetType === 'school') {
    return rule.targetSchoolId === schoolId;
  }
  return rule.targetType === 'all' || rule.targetStudentId === studentId;
}

function switchEffect(date: Date, rule: CalendarRule): Effect[] {
  const dateStr = toIsoDate(date);
  if (!rule.switchFromTo || dateStr < rule.startDate || dateStr > rule.endDate) {
    return [];
  }
  const [from, to, ...extra] = rule.switchFromTo.split('>').map((day) => day.trim());
  if (extra.length > 0) {
    return [];
  }
  const day = getDayOfWeek(date);
  const effects: Effect[] = [];
  if (day === from) {
    effects.push('A');
  }
  if (day === to) {
    effects.push('E');
  }
  return effects;
}

function ruleEffects(date: Date, rule: CalendarRule): Effect[] {
  if (rule.ruleType === 'Temporary Day Switch') {
    return switchEffect(date, rule);
  }
  if (!isRuleActiveForDate(date, rule)) {
    return [];
  }
  if (rule.ruleType === 'Extra Pickup Day') {
    return ['E'];
  }
  if (rule.ruleType === 'Early Dismissal') {
    return ['ED'];
  }
  return ABSENCE_TYPES.has(rule.ruleType) ? ['A'] : [];
}

export function detectConflicts(
  date: Date,
  statuses: IntermediateStatus[],
  rules: CalendarRule[],
  students: { id: string; schoolId: string }[]
): { resolved: IntermediateStatus[]; conflicts: ConflictInfo[] } {
  const conflicts: ConflictInfo[] = [];
  const studentSchoolMap = new Map(students.map((s) => [s.id, s.schoolId]));

  const resolved = statuses.map((s) => {
    if (s.appliedRuleIds.length <= 1) {
      return s;
    }

    const schoolId = studentSchoolMap.get(s.studentId) ?? '';

    const allEffects = rules
      .filter(
        (rule) =>
          rule.isActive &&
          s.appliedRuleIds.includes(rule.id) &&
          targets(rule, s.studentId, schoolId)
      )
      .flatMap((rule) =>
        ruleEffects(date, rule).map((targetStatus) => ({ ruleId: rule.id, targetStatus }))
      );

    const uniqueTargets = [...new Set(allEffects.map((e) => e.targetStatus))];

    if (uniqueTargets.length <= 1) {
      return s;
    }

    if (uniqueTargets.length === 2 && uniqueTargets.includes('A') && uniqueTargets.includes('ED')) {
      return {
        ...s,
        status: 'A' as const,
        effectiveDismissalTime: null,
      };
    }

    if (uniqueTargets.includes('E') && uniqueTargets.includes('A')) {
      conflicts.push({
        studentId: s.studentId,
        conflictingRules: allEffects.map((e) => ({
          ruleId: e.ruleId,
          targetStatus: e.targetStatus,
        })),
        description: 'Exception day conflicts with closure/absence rule',
      });
      return {
        ...s,
        status: s.status,
        appliedRuleIds: [],
      };
    }

    conflicts.push({
      studentId: s.studentId,
      conflictingRules: allEffects.map((e) => ({
        ruleId: e.ruleId,
        targetStatus: e.targetStatus,
      })),
      description: 'Multiple rules produce conflicting statuses',
    });

    return {
      ...s,
      appliedRuleIds: [],
    };
  });

  return { resolved, conflicts };
}
