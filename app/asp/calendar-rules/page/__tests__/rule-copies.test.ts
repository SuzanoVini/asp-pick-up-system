import { ruleCopies } from '@/asp/_lib/schemas/calendar-rule';
import { copyIds, coversEveryone, newRuleValues, toRulePayload } from '../RuleForm/rule-values';

const records = {
  schools: [
    { id: 'school-1', name: 'School One' },
    { id: 'school-2', name: 'School Two' },
  ],
  students: [
    { id: 'kid-1', name: 'Kid One' },
    { id: 'kid-2', name: 'Kid Two' },
    { id: 'kid-3', name: 'Kid Three' },
  ],
};

const absence = {
  ...newRuleValues(['Student Temporary Absence']),
  target_type: 'student',
  targets: ['kid-1', 'kid-2'],
  start_date: '2026-12-21',
  end_date: '2027-01-04',
};

describe('a rule for several schools or children', () => {
  it('is saved for the first, with one copy for each other', () => {
    const payload = toRulePayload(absence, records);
    expect(payload).toMatchObject({
      target_type: 'student',
      target_student_id: 'kid-1',
      target_name: 'Kid One',
    });
    expect('targets' in payload).toBe(false);
    expect(copyIds(absence, records)).toEqual(['kid-2']);
    const copies = ruleCopies({ ...payload, target_school_id: null }, [
      { id: 'kid-2', name: 'Kid Two' },
    ]);
    expect(
      copies.map((copy) => [copy.target_student_id, copy.target_name, copy.start_date])
    ).toEqual([['kid-2', 'Kid Two', '2026-12-21']]);
  });

  it('copies a school rule per school', () => {
    const closed = {
      ...absence,
      rule_type: 'School Pro-D Day',
      target_type: 'school',
      targets: ['school-2'],
    };
    expect(toRulePayload(closed, records)).toMatchObject({
      target_type: 'school',
      target_school_id: 'school-2',
    });
    const rule = { target_type: 'school', target_school_id: 'school-2', target_student_id: null };
    expect(ruleCopies(rule, [{ id: 'school-1', name: 'School One' }])).toEqual([
      { ...rule, target_school_id: 'school-1', target_name: 'School One' },
    ]);
  });

  it('becomes one rule for everyone when every school or child is ticked', () => {
    const everySchool = { ...absence, target_type: 'school', targets: ['school-1', 'school-2'] };
    expect(coversEveryone(everySchool, records)).toBe(true);
    expect(toRulePayload(everySchool, records)).toMatchObject({
      target_type: 'all',
      target_school_id: null,
    });
    expect(copyIds(everySchool, records)).toEqual([]);
    const everyChild = { ...absence, targets: ['kid-1', 'kid-2', 'kid-3'] };
    expect(toRulePayload(everyChild, records)).toMatchObject({
      target_type: 'all',
      target_name: 'ALL',
    });
    expect(coversEveryone(absence, records)).toBe(false);
  });

  it('never widens a child-only rule or an edit to everyone', () => {
    const extra = {
      ...absence,
      rule_type: 'Extra Pickup Day',
      targets: ['kid-1', 'kid-2', 'kid-3'],
    };
    expect(toRulePayload(extra, records)).toMatchObject({ target_type: 'student' });
    expect(copyIds(extra, records)).toEqual(['kid-2', 'kid-3']);
    const onlySchool = {
      ...records,
      schools: [{ id: 'school-1', name: 'School One' }],
      isEditing: true,
    };
    const edit = { ...absence, target_type: 'school', targets: ['school-1'] };
    expect(toRulePayload(edit, onlySchool)).toMatchObject({
      target_type: 'school',
      target_school_id: 'school-1',
    });
  });

  it('copies nothing for a rule for everyone', () => {
    const rule = { target_type: 'all', target_school_id: null, target_student_id: null };
    expect(ruleCopies(rule, records.students)).toEqual([]);
  });
});
