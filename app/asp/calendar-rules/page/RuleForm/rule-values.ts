import { RULE_TYPES, STUDENT_ONLY_TYPES } from '@/asp/_lib/schemas/calendar-rule';

interface NamedRecord {
  id: string;
  name: string;
}

const RULE_DEFAULTS = {
  rule_type: 'District-Wide Break',
  target_type: 'all',
  /** The schools or children ticked; each gets its own copy of the rule. */
  targets: [] as string[],
  start_date: '',
  end_date: '',
  days_of_week: [] as string[],
  switch_from_to: 'Mon>Tue',
  description: '',
  start_week: '',
  early_dismissal_time: '',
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

type Records = {
  schools: NamedRecord[];
  students: NamedRecord[];
  /** Editing one saved rule: it stays for its one school or child, never widened to everyone. */
  isEditing?: boolean;
};

function listFor(targetType: string, records: Records): NamedRecord[] {
  if (targetType === 'school') {
    return records.schools;
  }
  return targetType === 'student' ? records.students : [];
}

/**
 * Every school, or every child, ticked on a new rule: the rule is simply for everyone. Not a rule
 * only a child can have (a moved day, an extra pick-up), and never an edit.
 */
export function coversEveryone(values: typeof RULE_DEFAULTS, records: Records): boolean {
  if (records.isEditing || STUDENT_ONLY_TYPES.includes(values.rule_type)) {
    return false;
  }
  const list = listFor(values.target_type, records);
  return list.length > 1 && list.every((record) => values.targets.includes(record.id));
}

/** Who the rule is for: everyone, or its first school or child (the rest become copies). */
function target(values: typeof RULE_DEFAULTS, records: Records) {
  const first = values.targets[0] ?? '';
  const name = listFor(values.target_type, records).find((record) => record.id === first)?.name;
  if (values.target_type === 'school' && !coversEveryone(values, records)) {
    return {
      target_type: 'school',
      target_school_id: first || null,
      target_student_id: null,
      target_name: name ?? '',
    };
  }
  if (values.target_type === 'student' && !coversEveryone(values, records)) {
    return {
      target_type: 'student',
      target_school_id: null,
      target_student_id: first || null,
      target_name: name ?? '',
    };
  }
  return {
    target_type: 'all',
    target_school_id: null,
    target_student_id: null,
    target_name: 'ALL',
  };
}

/** The other schools or children ticked, each to get its own copy. None when it is everyone. */
export function copyIds(values: typeof RULE_DEFAULTS, records: Records): string[] {
  if (values.target_type === 'all' || coversEveryone(values, records)) {
    return [];
  }
  return values.targets.slice(1);
}

/** A saved rule's values for the form: its one school or child, ticked. */
export function ruleValues(
  defaults: typeof RULE_DEFAULTS,
  rule: { target_school_id: string | null; target_student_id: string | null } | undefined
): typeof RULE_DEFAULTS {
  const id = rule?.target_school_id ?? rule?.target_student_id;
  return { ...defaults, targets: id ? [id] : [] };
}

export function toRulePayload(values: typeof RULE_DEFAULTS, records: Records) {
  const uses = ruleFields(values.rule_type);
  const when = (used: boolean, value: string) => (used && value ? value : null);
  const { targets: _targets, ...rest } = values;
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
