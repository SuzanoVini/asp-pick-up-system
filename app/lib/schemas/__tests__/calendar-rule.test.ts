import { calendarRuleSchema } from '../calendar-rule';

// Shaped like the demo data's ids, which are not version 4 UUIDs.
const seededId = 'b0000000-0000-0000-0000-000000000001';

const absence = {
  rule_type: 'Student Temporary Absence',
  target_type: 'student',
  target_student_id: seededId,
  target_school_id: null,
  start_date: '2026-10-05',
  end_date: '2026-10-09',
};

function errorsFor(rule: Record<string, unknown>) {
  const parsed = calendarRuleSchema.safeParse({ ...absence, ...rule });
  return parsed.success ? {} : parsed.error.flatten().fieldErrors;
}

describe('calendarRuleSchema', () => {
  it('accepts a rule for a child from the demo data', () => {
    expect(errorsFor({})).toEqual({});
  });

  it.each([
    'Monday>Wed',
    'Mon>Mon',
    'Mon',
    'Mon>Sat',
    '',
    null,
  ])('rejects the day switch %p', (switch_from_to) => {
    const errors = errorsFor({ rule_type: 'Temporary Day Switch', switch_from_to });
    expect(errors).toHaveProperty('switch_from_to');
  });

  it('accepts a day switch', () => {
    const rule = { rule_type: 'Temporary Day Switch', switch_from_to: 'Mon>Wed' };
    expect(errorsFor(rule)).toEqual({});
  });

  it.each([
    ['end_date', { end_date: '2026-10-01' }],
    ['start_date', { start_date: '2026-02-30' }],
    ['target_student_id', { target_student_id: '' }],
    ['target_school_id', { target_type: 'school' }],
    ['target_type', { rule_type: 'Extra Pickup Day', target_type: 'all' }],
    ['start_week', { rule_type: 'Attends Every Other Week' }],
    ['rule_type', { rule_type: 'Snow Day' }],
    ['early_dismissal_time', { early_dismissal_time: 'noon' }],
  ])('explains a bad %s', (field, rule) => {
    expect(errorsFor(rule)).toHaveProperty(field);
  });
});
