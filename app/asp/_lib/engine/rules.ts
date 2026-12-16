import { daysBetween, weekdayOf } from '@/asp/_lib/utils/dates';
import type { CalendarRule, DayOfWeek, RuleType, Student } from './types';

/** These differ only in name: each makes the child absent. */
const ABSENCE_TYPES = new Set<RuleType>([
  'District-Wide Break',
  'District Pro-D Day',
  'School-Specific Holiday',
  'School Pro-D Day',
  'Student Temporary Absence',
  'Student Recurring Schedule',
]);

/** Splits "Mon>Wed" into its days. Null unless both are different weekdays. */
export function parseSwitch(value: string | null): { from: DayOfWeek; to: DayOfWeek } | null {
  const match = /^(Mon|Tue|Wed|Thu|Fri)>(Mon|Tue|Wed|Thu|Fri)$/.exec(value ?? '');
  if (!match || match[1] === match[2]) {
    return null;
  }
  return { from: match[1] as DayOfWeek, to: match[2] as DayOfWeek };
}

export function isTarget(rule: CalendarRule, student: Pick<Student, 'id' | 'schoolId'>): boolean {
  if (rule.targetType === 'all') {
    return true;
  }
  return rule.targetType === 'school'
    ? rule.targetSchoolId === student.schoolId
    : rule.targetStudentId === student.id;
}

export function isInDates(rule: CalendarRule, date: string): boolean {
  return rule.isActive && date >= rule.startDate && date <= rule.endDate;
}

export function isOnWeekday(rule: CalendarRule, date: string): boolean {
  const weekday = weekdayOf(date);
  return !rule.daysOfWeek?.length || (weekday !== null && rule.daysOfWeek.includes(weekday));
}

/** Weeks are 7-day blocks from the rule's start date, not calendar weeks. */
export function isOffWeek(rule: CalendarRule, date: string): boolean {
  if (!rule.startWeek) {
    return false;
  }
  const isEvenWeek = Math.floor(daysBetween(rule.startDate, date) / 7) % 2 === 0;
  return rule.startWeek === 'Absent' ? isEvenWeek : !isEvenWeek;
}

export interface MatchingRules {
  absences: CalendarRule[];
  earlyDismissals: CalendarRule[];
  extras: CalendarRule[];
  switchesAway: CalendarRule[];
  switchesTo: CalendarRule[];
}

/** The rules that apply to a child on a date, by what they do. */
export function matchRules(rules: CalendarRule[], student: Student, date: string): MatchingRules {
  const inDates = rules.filter((rule) => isInDates(rule, date) && isTarget(rule, student));
  const today = inDates.filter((rule) => isOnWeekday(rule, date));
  const weekday = weekdayOf(date);
  // A switch names its own days, so the rule's weekday list does not apply.
  const switches = inDates.filter((rule) => rule.ruleType === 'Temporary Day Switch');

  return {
    absences: today.filter(
      (rule) =>
        ABSENCE_TYPES.has(rule.ruleType) ||
        (rule.ruleType === 'Attends Every Other Week' && isOffWeek(rule, date))
    ),
    earlyDismissals: today.filter((rule) => rule.ruleType === 'Early Dismissal'),
    extras: today.filter((rule) => rule.ruleType === 'Extra Pickup Day'),
    switchesAway: switches.filter((rule) => parseSwitch(rule.switchFromTo)?.from === weekday),
    switchesTo: switches.filter((rule) => parseSwitch(rule.switchFromTo)?.to === weekday),
  };
}
