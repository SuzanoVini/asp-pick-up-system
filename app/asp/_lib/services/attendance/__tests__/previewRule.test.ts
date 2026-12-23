import { makeInput } from '@/asp/_lib/engine/__tests__/helpers';
import type { CalendarRule } from '@/asp/_lib/engine/types';
import { findAffected } from '../previewRule';

const baseline = makeInput({ date: '' });
const baselineOn = () => baseline;
const rule: CalendarRule = {
  id: 'preview',
  ruleType: 'Student Temporary Absence',
  targetType: 'all',
  targetStudentId: null,
  targetSchoolId: null,
  startDate: '2026-10-05',
  endDate: '2026-10-09',
  daysOfWeek: null,
  switchFromTo: null,
  startWeek: null,
  earlyDismissalTime: null,
  isActive: true,
};

describe('findAffected', () => {
  it('lists who changes, from when and for how long', () => {
    expect(findAffected(baselineOn, rule, '2026-10-01')).toEqual([
      { name: 'Student Alpha', firstDate: '2026-10-05', days: 5, from: 'P', to: 'A' },
    ]);
  });

  it('counts only days still to come', () => {
    expect(findAffected(baselineOn, rule, '2026-10-08')).toMatchObject([
      { firstDate: '2026-10-08', days: 2 },
    ]);
  });

  it('includes the copies of a student rule for other children', () => {
    const [student] = baseline.students;
    const forSomeoneElse: CalendarRule = {
      ...rule,
      targetType: 'student',
      targetStudentId: 'other',
    };
    expect(findAffected(baselineOn, forSomeoneElse, '2026-10-01')).toEqual([]);
    const copy = { ...forSomeoneElse, id: 'preview-copy', targetStudentId: student?.id ?? '' };
    expect(findAffected(baselineOn, forSomeoneElse, '2026-10-01', [copy])).toMatchObject([
      { name: 'Student Alpha', days: 5 },
    ]);
  });

  it('is empty when nothing changes', () => {
    const elsewhere: CalendarRule = { ...rule, targetType: 'school', targetSchoolId: 'other' };
    expect(findAffected(baselineOn, elsewhere, '2026-10-01')).toEqual([]);
  });
});
