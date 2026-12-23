import { computeAttendance } from '@/asp/_lib/engine/compute-attendance';
import type { AttendanceInput, AttendanceStatus, CalendarRule } from '@/asp/_lib/engine/types';
import type { Db } from '@/asp/_lib/supabase/db';
import { addDays, todayInTimeZone } from '@/asp/_lib/utils/dates';
import { loadAttendanceInput } from './loadAttendanceDay';

export interface AffectedStudent {
  name: string;
  firstDate: string;
  days: number;
  from: AttendanceStatus;
  to: AttendanceStatus;
}

const MAX_DAYS = 60;

type Baseline = Omit<AttendanceInput, 'date' | 'overrides'>;

/** Who has another status with the extra rules than without, on a date. */
function changesOn(date: string, baseline: Baseline, extra: readonly CalendarRule[]) {
  const before = computeAttendance({ ...baseline, date, overrides: [] });
  const rules = [...baseline.rules, ...extra];
  const after = computeAttendance({ ...baseline, rules, date, overrides: [] });
  // Both come in the order of the students.
  return baseline.students.flatMap(({ id, name }, index) => {
    const from = before[index]?.status;
    const to = after[index]?.status;
    return from && to && from !== to ? [{ id, name, from, to }] : [];
  });
}

/** Compares each day with and without the rule. */
export function findAffected(
  /** The children and rules as they are on a date. */
  baselineOn: (date: string) => Baseline,
  rule: CalendarRule,
  today: string,
  copies: readonly CalendarRule[] = []
) {
  const affected = new Map<string, AffectedStudent>();
  let date = rule.startDate > today ? rule.startDate : today;

  for (let day = 0; day < MAX_DAYS && date <= rule.endDate; day += 1, date = addDays(date, 1)) {
    for (const { id, ...change } of changesOn(date, baselineOn(date), [rule, ...copies])) {
      const known = affected.get(id);
      if (known) {
        known.days += 1;
      } else {
        affected.set(id, { ...change, firstDate: date, days: 1 });
      }
    }
  }
  return [...affected.values()].sort((a, b) => a.name.localeCompare(b.name));
}

interface RuleForm {
  rule_type: CalendarRule['ruleType'];
  target_type: CalendarRule['targetType'];
  target_student_id: string | null;
  target_school_id: string | null;
  start_date: string;
  end_date: string;
  days_of_week?: CalendarRule['daysOfWeek'] | undefined;
  switch_from_to?: string | null | undefined;
  start_week?: CalendarRule['startWeek'] | undefined;
}

export async function previewRule(
  supabase: Db,
  form: RuleForm,
  replacesId: string | undefined,
  alsoFor: readonly string[] = []
) {
  const { on, calendarRules, settings } = await loadAttendanceInput(supabase);
  const rules = calendarRules.filter((rule) => rule.id !== replacesId);
  const rule: CalendarRule = {
    id: 'preview',
    ruleType: form.rule_type,
    targetType: form.target_type,
    targetStudentId: form.target_student_id,
    targetSchoolId: form.target_school_id,
    startDate: form.start_date,
    endDate: form.end_date,
    daysOfWeek: form.days_of_week ?? null,
    switchFromTo: form.switch_from_to ?? null,
    startWeek: form.start_week ?? null,
    earlyDismissalTime: null,
    isActive: true,
  };
  // The same rule for the other schools or children chosen, as it would be saved.
  const copies = alsoFor.flatMap((id): CalendarRule[] => {
    if (rule.targetType === 'school' && id !== rule.targetSchoolId) {
      return [{ ...rule, id: `preview-${id}`, targetSchoolId: id }];
    }
    if (rule.targetType === 'student' && id !== rule.targetStudentId) {
      return [{ ...rule, id: `preview-${id}`, targetStudentId: id }];
    }
    return [];
  });
  const today = todayInTimeZone(settings.timezone);
  return findAffected((date) => ({ ...on(date).input, rules }), rule, today, copies);
}
