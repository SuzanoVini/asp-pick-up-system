interface NamedRecord {
  id: string;
  name: string;
}

export const RULE_TYPES = [
  'District-Wide Break',
  'District Pro-D Day',
  'School-Specific Holiday',
  'School Pro-D Day',
  'Early Dismissal',
  'Student Temporary Absence',
  'Attends Every Other Week',
  'Temporary Day Switch',
  'Extra Pickup Day',
] as const;

export const RULE_DEFAULTS = {
  rule_type: 'District-Wide Break',
  target_type: 'all',
  target_school_id: '',
  target_student_id: '',
  start_date: '',
  end_date: '',
  days_of_week: [] as string[],
  switch_from_to: '',
  description: '',
  start_week: '',
  early_dismissal_time: '',
};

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
  return {
    ...values,
    ...target(values, records),
    days_of_week: uses.days ? values.days_of_week : null,
    switch_from_to: when(uses.switchDays, values.switch_from_to),
    start_week: when(uses.startWeek, values.start_week),
    early_dismissal_time: when(uses.earlyTime, values.early_dismissal_time),
    description: values.description || null,
    is_active: true,
  };
}
