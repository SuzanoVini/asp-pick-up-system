import type { CalendarRule } from '../types';
import { attend, MON, type Scenario, WED } from './helpers';

const early: Partial<CalendarRule> = { ruleType: 'Early Dismissal', targetType: 'school' };
const wednesdayEarly = { weekdayDismissalTimes: { Wed: '14:00' } };

function timeOf(scenario: Scenario) {
  return attend(scenario).dismissalTime;
}

describe('dismissal time', () => {
  it('falls back from the child, to the school, to the setting', () => {
    const settings = { defaultDismissalTime: '15:10' };
    const noSchoolTime = { standardDismissalTime: null };
    expect(timeOf({ date: MON, student: { dismissalTime: '15:20' } })).toBe('15:20');
    expect(timeOf({ date: MON, school: { standardDismissalTime: '15:30' } })).toBe('15:30');
    expect(timeOf({ date: MON, school: noSchoolTime, settings })).toBe('15:10');
  });

  it('lets the setting choose between a special weekday and a child’s own time', () => {
    const scenario = { date: WED, school: wednesdayEarly, student: { dismissalTime: '15:20' } };
    expect(timeOf({ ...scenario, settings: { specialTimeWins: 'school' } })).toBe('14:00');
    expect(timeOf({ ...scenario, settings: { specialTimeWins: 'student' } })).toBe('15:20');
  });

  it('uses the early time over a special weekday and a child’s own time', () => {
    const school = { ...wednesdayEarly, earlyDismissalTime: '13:30' };
    const student = { dismissalTime: '15:20' };
    expect(timeOf({ date: WED, school, student, rules: [early] })).toBe('13:30');
  });

  it('makes a school day that always finishes early an early dismissal, at its own time', () => {
    const school = {
      ...wednesdayEarly,
      standardDismissalTime: '15:00',
      earlyDismissalTime: '13:30',
    };
    expect(attend({ date: WED, school })).toMatchObject({ status: 'ED', dismissalTime: '14:00' });
    // Other days are as usual.
    expect(attend({ date: MON, school })).toMatchObject({ status: 'P', dismissalTime: '15:00' });
    // A weekday that finishes later is not early.
    const late = { weekdayDismissalTimes: { Wed: '15:30' }, standardDismissalTime: '15:00' };
    expect(attend({ date: WED, school: late })).toMatchObject({
      status: 'P',
      dismissalTime: '15:30',
    });
    // A one-off early dismissal that day still uses its own time.
    expect(timeOf({ date: WED, school, rules: [early] })).toBe('13:30');
    // A child whose own time wins is not early that day.
    const ownTime = {
      student: { dismissalTime: '15:20' },
      settings: { specialTimeWins: 'student' as const },
    };
    expect(attend({ date: WED, school, ...ownTime })).toMatchObject({
      status: 'P',
      dismissalTime: '15:20',
    });
    // Early dismissal set by hand keeps the early time.
    expect(attend({ date: WED, school, override: { status: 'ED' } })).toMatchObject({
      status: 'ED',
      dismissalTime: '13:30',
    });
  });

  it('picks the most specific early time', () => {
    const everyone = { ...early, targetType: 'all', earlyDismissalTime: '12:00' } as const;
    const school = { ...early, earlyDismissalTime: '12:30' };
    const child = { ...early, targetType: 'student', earlyDismissalTime: '13:15' } as const;
    const student = { earlyDismissalTime: '13:00' };
    const scenario = { date: MON, settings: { defaultEarlyDismissalTime: '14:15' } };

    expect(timeOf({ ...scenario, student, rules: [everyone, school, child] })).toBe('13:15');
    expect(timeOf({ ...scenario, student, rules: [everyone, school] })).toBe('13:00');
    expect(timeOf({ ...scenario, rules: [everyone, school] })).toBe('12:30');
    expect(timeOf({ ...scenario, rules: [everyone] })).toBe('12:00');
    expect(timeOf({ ...scenario, rules: [early] })).toBe('14:00');
    const unset = { earlyDismissalTime: null };
    expect(timeOf({ ...scenario, school: unset, rules: [early] })).toBe('14:15');
  });

  it('puts a time set by hand first', () => {
    const override = { status: 'ED', dismissalTime: '13:45' } as const;
    expect(timeOf({ date: MON, override, rules: [early] })).toBe('13:45');
    expect(timeOf({ date: MON, override: { status: 'P', dismissalTime: '15:45' } })).toBe('15:45');
  });

  it('resolves the early time for an early dismissal set by hand without a time', () => {
    expect(timeOf({ date: MON, override: { status: 'ED' } })).toBe('14:00');
  });

  it('has no time for a child who is not coming', () => {
    expect(timeOf({ date: MON, override: { status: 'A' } })).toBeNull();
    expect(timeOf({ date: MON, override: { status: 'N' } })).toBeNull();
  });

  it('drops the seconds the database adds', () => {
    expect(timeOf({ date: MON, school: { standardDismissalTime: '15:30:00' } })).toBe('15:30');
  });
});
