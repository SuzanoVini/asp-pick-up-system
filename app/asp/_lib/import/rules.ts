import { calendarRuleSchema } from '@/asp/_lib/schemas/calendar-rule';
import { isTicked, parseDate, sameName } from './parse';

type Rule = ReturnType<typeof calendarRuleSchema.parse> & {
  description: string | null;
  is_active: boolean;
};

export interface RuleImport {
  rules: Rule[];
  skipped: { row: string; reason: string }[];
}

interface Named {
  id: string;
  name: string;
}

function findId(records: readonly Named[], name: string) {
  return records.find((record) => sameName(record.name) === sameName(name))?.id ?? null;
}

/** Days (column F): a list such as Mon,Wed, or a switch such as Mon>Wed. */
function readDays(days: string) {
  const isSwitch = days.includes('>');
  return {
    days_of_week: isSwitch || !days ? null : days.split(',').map((day) => day.trim()),
    switch_from_to: isSwitch ? days.replace(/\s/g, '') : null,
  };
}

/** Who a rule is for, from the sheet's columns B and C. */
function readTarget(cells: string[], known: { students: Named[]; schools: Named[] }) {
  const [, appliesTo = '', name = '', , , days = ''] = cells;
  const isStudent = sameName(appliesTo) === 'student';
  // As on the sheet, ALL means every school, and only for a rule that applies to schools.
  const isAll = !isStudent && name.trim() === 'ALL';
  const school = isAll ? ('all' as const) : ('school' as const);
  return {
    target_type: isStudent ? ('student' as const) : school,
    target_student_id: isStudent ? findId(known.students, name) : null,
    target_school_id: isStudent || isAll ? null : findId(known.schools, name),
    target_name: name.trim(),
    ...readDays(days),
  };
}

function readRule(cells: string[], known: { students: Named[]; schools: Named[] }) {
  const [type = '', , , start = '', end = '', , description = '', startWeek = '', active = ''] =
    cells;
  return {
    rule_type: type.trim(),
    ...readTarget(cells, known),
    start_date: parseDate(start) ?? start,
    end_date: parseDate(end) ?? end,
    description: description || null,
    start_week: startWeek || null,
    is_active: active ? isTicked(active) : true,
  };
}

/** Why a row cannot become a rule, or null when it can. */
function problemWith(cells: string[], rule: ReturnType<typeof readRule>): string | null {
  const appliesTo = sameName(cells[1] ?? '');
  if (appliesTo !== 'school' && appliesTo !== 'student') {
    return 'Applies to must be School or Student';
  }
  if (rule.target_type !== 'all' && !rule.target_student_id && !rule.target_school_id) {
    return `"${rule.target_name}" was not found`;
  }
  return null;
}

/**
 * What importing the Calendar Rules tab would do. Nothing is saved here. A rule whose school or
 * child is not found, or that would do nothing, is left out with the reason.
 */
export function planRuleImport(
  rows: string[][],
  known: { students: Named[]; schools: Named[] }
): RuleImport {
  const plan: RuleImport = { rules: [], skipped: [] };
  for (const cells of rows.filter((row) => sameName(row[0] ?? '') !== 'rule type')) {
    const rule = readRule(cells, known);
    const parsed = calendarRuleSchema.safeParse(rule);
    const row = cells.slice(0, 6).join(' | ');
    const problem =
      problemWith(cells, rule) ??
      (parsed.success ? null : (parsed.error.issues[0]?.message ?? 'Not a valid rule'));
    if (problem || !parsed.success) {
      plan.skipped.push({ row, reason: problem ?? 'Not a valid rule' });
    } else {
      plan.rules.push({ ...parsed.data, description: rule.description, is_active: rule.is_active });
    }
  }
  return plan;
}
