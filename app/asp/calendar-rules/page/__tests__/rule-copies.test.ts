import { ruleCopies } from '@/asp/_lib/schemas/calendar-rule';

const kids = [
  { id: 'kid-1', name: 'Kid One' },
  { id: 'kid-2', name: 'Kid Two' },
  { id: 'kid-3', name: 'Kid Three' },
];

const absence = {
  rule_type: 'Student Temporary Absence',
  target_type: 'student',
  target_student_id: 'kid-1',
  target_name: 'Kid One',
  start_date: '2026-12-21',
  end_date: '2027-01-04',
};

describe('the same rule for several children', () => {
  it('makes one copy per other child, each named for its child', () => {
    const copies = ruleCopies(absence, kids);
    expect(copies.map((copy) => [copy.target_student_id, copy.target_name])).toEqual([
      ['kid-2', 'Kid Two'],
      ['kid-3', 'Kid Three'],
    ]);
    expect(copies.every((copy) => copy.start_date === '2026-12-21')).toBe(true);
  });

  it('makes no copies of a rule for everyone or a school', () => {
    expect(
      ruleCopies({ ...absence, target_type: 'school', target_student_id: null }, kids)
    ).toEqual([]);
    expect(ruleCopies({ ...absence, target_type: 'all', target_student_id: null }, kids)).toEqual(
      []
    );
  });
});
