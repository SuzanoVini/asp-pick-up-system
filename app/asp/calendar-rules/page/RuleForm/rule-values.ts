import { RULE_TYPES } from '@/asp/_lib/schemas/calendar-rule';

interface NamedRecord {
  id: string;
  name: string;
}

const RULE_DEFAULTS = {
  rule_type: 'District-Wide Break',
  target_type: 'all',
  target_school_id: '',
  target_student_id: '',
  start_date: '',
  end_date: '',
  days_of_week: [] as string[],
  switch_from_to: 'Mon>Tue',
  description: '',
  start_week: '',
  early_dismissal_time: '',
  /** More children to give the same rule, each their own copy. Only when creating. */
  also_for: [] as string[],
};

export type RuleTypeNames = Partial<Record<string, string>>;

export function ruleTypeName(type: string, names: RuleTypeNames): string {
  return names[type] ?? type;
}

const TARGET_BY_TYPE: Record<string, string> = {
  'District-Wide Break': 'all',
  'District Pro-D Day': 'all',
  'School-Specific Holiday': 'school',
  'School Pro-D Day': 'school',
  'Early Dismissal': 'school',
};

export function targetTypeFor(ruleType: string): string {
  return TARGET_BY_TYPE[ruleType] ?? 'student';
}

/** Which optional fields a rule type uses. */
export function ruleFields(ruleType: string) {
  const isSwitch = ruleType === 'Temporary Day Switch';
  return {
    days: !isSwitch,
    switchDays: isSwitch,
    startWeek: ruleType === 'Attends Every Other Week',
    earlyTime: ruleType === 'Early Dismissal',
  };
}

function target(
  values: typeof RULE_DEFAULTS,
  records: { schools: NamedRecord[]; students: NamedRecord[] }
) {
  const nameOf = (list: NamedRecord[], id: string) =>
    list.find((record) => record.id === id)?.name ?? '';
  const { target_school_id: school, target_student_id: student } = values;

  if (values.target_type === 'school') {
    const name = nameOf(records.schools, school);
    return { target_school_id: school || null, target_student_id: null, target_name: name };
  }
  if (values.target_type === 'student') {
    const name = nameOf(records.students, student);
    return { target_school_id: null, target_student_id: student || null, target_name: name };
  }
  return { target_school_id: null, target_student_id: null, target_name: 'ALL' };
}

export function toRulePayload(
  values: typeof RULE_DEFAULTS,
  records: { schools: NamedRecord[]; students: NamedRecord[] }
) {
  const uses = ruleFields(values.rule_type);
  const when = (used: boolean, value: string) => (used && value ? value : null);
  const { also_for: _alsoFor, ...rest } = values;
  return {
    ...rest,
    ...target(values, records),
    days_of_week: uses.days ? values.days_of_week : null,
    switch_from_to: when(uses.switchDays, values.switch_from_to),
    start_week: when(uses.startWeek, values.start_week),
    early_dismissal_time: when(uses.earlyTime, values.early_dismissal_time),
    description: values.description || null,
  };
}

/** A saved rule keeps its type even when that type is no longer offered. */
export function selectableTypes(offered: readonly string[], current: string | undefined) {
  return RULE_TYPES.filter((type) => offered.includes(type) || type === current);
}

/** A blank form, starting on the first type offered. */
export function newRuleValues(types: readonly string[]): typeof RULE_DEFAULTS {
  const type = types[0] ?? RULE_DEFAULTS.rule_type;
  return { ...RULE_DEFAULTS, rule_type: type, target_type: targetTypeFor(type) };
}
