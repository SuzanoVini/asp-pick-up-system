import { answerOf, emailsOf, finishing, mayStartHighSchool } from '../rows';

const enrollment = (student_id: string, end_date: string, other = {}) => ({
  student_id,
  school_year_id: 'y',
  status: 'active' as const,
  end_date,
  closed_reason: null,
  ...other,
});

it('counts who finished the year, a membership that stopped in its last two weeks included', () => {
  const rows = [
    enrollment('to the end', '2027-06-30'),
    enrollment('stopped in June', '2027-06-18'),
    enrollment('left in May', '2027-05-10'),
    enrollment('said no', '2027-06-30', { closed_reason: 'not_returning' }),
    enrollment('cancelled', '2027-06-30', { status: 'cancelled' }),
    enrollment('another year', '2027-06-30', { school_year_id: 'x' }),
  ];
  expect([...finishing(rows, { id: 'y', ends_on: '2027-06-30' })]).toEqual([
    'to the end',
    'stopped in June',
  ]);
});

it('is overdue the day after the answer was due', () => {
  const pending = { status: 'pending' as const, reply_by: '2027-06-15' };
  expect(answerOf(pending, '2027-06-15')).toBe('waiting');
  expect(answerOf(pending, '2027-06-16')).toBe('overdue');
  expect(answerOf({ ...pending, reply_by: null }, '2027-06-16')).toBe('waiting');
  expect(answerOf({ ...pending, status: 'active' }, '2027-06-16')).toBe('coming');
});

it('lists each email once, siblings sharing a parent', () => {
  const guardians = [
    { student_id: 'a', email: 'One@example.test' },
    { student_id: 'b', email: 'one@example.test ' },
    { student_id: 'b', email: null },
    { student_id: 'c', email: 'other@example.test' },
  ];
  expect(emailsOf([{ student_id: 'a' }, { student_id: 'b' }], guardians)).toEqual([
    'one@example.test',
  ]);
});

it('says who turns the high-school age in the calendar year the year starts', () => {
  expect(mayStartHighSchool('2014-12-30', '2027-09-01', 13)).toBe(true);
  expect(mayStartHighSchool('2015-01-02', '2027-09-01', 13)).toBe(false);
  expect(mayStartHighSchool(null, '2027-09-01', 13)).toBe(false);
});
