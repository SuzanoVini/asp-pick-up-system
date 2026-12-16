import { allowedStatuses, canMarkAbsent, computeAttendance } from '../compute-attendance';
import type { CalendarRule } from '../types';
import {
  attend,
  FRI,
  MON,
  makeInput,
  NEXT_MON,
  NEXT_WED,
  SAT,
  statusOf,
  TUE,
  WED,
} from './helpers';

type Rule = Partial<CalendarRule>;

const closure: Rule = { ruleType: 'School-Specific Holiday', targetType: 'school' };
const early: Rule = { ruleType: 'Early Dismissal', targetType: 'school' };
const extra: Rule = { ruleType: 'Extra Pickup Day' };
const switchDays: Rule = {
  ruleType: 'Temporary Day Switch',
  switchFromTo: 'Mon>Wed',
  startDate: MON,
  endDate: FRI,
};
const wednesdayOff = { enrollment: { contractDays: ['Mon', 'Tue', 'Thu', 'Fri'] } } as {
  enrollment: { contractDays: ('Mon' | 'Tue' | 'Thu' | 'Fri')[] };
};
const mondayDropOff = { enrollment: { dropOffDays: ['Mon'] as 'Mon'[] } };

// Numbers refer to the acceptance list in the replication spec, G6.
describe('acceptance list', () => {
  it('1: scheduled, no rules', () => {
    expect(statusOf({ date: MON })).toBe('P');
  });

  it('2: school closed', () => {
    expect(statusOf({ date: MON, rules: [closure] })).toBe('A');
  });

  it('3: a closure does not affect a day off', () => {
    expect(statusOf({ date: WED, ...wednesdayOff, rules: [closure] })).toBe('N');
  });

  it('4: a closure beats early dismissal, in either order', () => {
    expect(statusOf({ date: MON, rules: [closure, early] })).toBe('A');
    expect(statusOf({ date: MON, rules: [early, closure] })).toBe('A');
  });

  it('5: early dismissal uses the time of that school', () => {
    const result = attend({ date: MON, school: { earlyDismissalTime: '14:30' }, rules: [early] });
    expect(result).toMatchObject({ status: 'ED', dismissalTime: '14:30' });
  });

  it('6: a school that always finishes early on Wednesday', () => {
    const school = { weekdayDismissalTimes: { Wed: '14:00' } };
    // The owner's call: shown as an early dismissal (ED), at the school's own Wednesday time.
    expect(attend({ date: WED, school })).toMatchObject({ status: 'ED', dismissalTime: '14:00' });
    expect(attend({ date: TUE, school })).toMatchObject({ status: 'P', dismissalTime: '15:00' });
  });

  it('7: every other week, starting absent', () => {
    const rules: Rule[] = [
      { ruleType: 'Attends Every Other Week', startDate: MON, startWeek: 'Absent' },
    ];
    expect(statusOf({ date: MON, rules })).toBe('A');
    expect(statusOf({ date: NEXT_MON, rules })).toBe('P');
  });

  it.each([
    ['back', ['2026-10-26', '2026-11-02', '2026-11-09']],
    ['forward', ['2027-03-08', '2027-03-15', '2027-03-22']],
  ])('8: every other week while clocks go %s', (_label, dates) => {
    const rule: Rule = {
      ruleType: 'Attends Every Other Week',
      startDate: dates[0] ?? '',
      endDate: '2027-12-31',
      startWeek: 'Absent',
    };
    expect(dates.map((date) => statusOf({ date, rules: [rule] }))).toEqual(['A', 'P', 'A']);
  });

  it('9: a day switch moves one day, then the normal week returns', () => {
    const scenario = { ...wednesdayOff, rules: [switchDays] };
    expect(statusOf({ date: MON, ...scenario })).toBe('A');
    expect(statusOf({ date: WED, ...scenario })).toBe('E');
    expect(statusOf({ date: NEXT_MON, ...scenario })).toBe('P');
    expect(statusOf({ date: NEXT_WED, ...scenario })).toBe('N');
  });

  it('10: a day switch does not hide a closure on another day', () => {
    const closedFriday = { ...closure, startDate: FRI, endDate: FRI };
    expect(statusOf({ date: FRI, rules: [switchDays, closedFriday] })).toBe('A');
  });

  it('11: an extra or switched pickup on a closure goes back to a non-attending day', () => {
    expect(statusOf({ date: WED, ...wednesdayOff, rules: [extra, closure] })).toBe('N');
    expect(statusOf({ date: WED, ...wednesdayOff, rules: [switchDays, closure] })).toBe('N');
    const away: Rule = { ruleType: 'Student Temporary Absence', targetType: 'student' };
    expect(statusOf({ date: WED, ...wednesdayOff, rules: [extra, away] })).toBe('N');
  });

  it('only pairs an extra pickup with a non-attending day when set by hand', () => {
    expect(allowedStatuses('N')).toEqual(['N', 'E']);
    expect(allowedStatuses('E')).toEqual(['N', 'E']);
    expect(allowedStatuses('P')).toEqual(['P', 'A', 'N', 'ED', 'D']);
    expect(attend({ date: WED, ...wednesdayOff, rules: [extra] }).scheduledStatus).toBe('E');
    expect(allowedStatuses('A')).toEqual([]);
  });

  it('ignores a status set by hand that the day does not allow', () => {
    // E on a scheduled day, and A on a day the child is not scheduled.
    expect(attend({ date: MON, override: { status: 'E' } })).toMatchObject({
      status: 'P',
      isManualOverride: false,
    });
    expect(statusOf({ date: WED, ...wednesdayOff, override: { status: 'A' } })).toBe('N');
  });

  it('goes back to a pickup once a drop-off no longer applies', () => {
    // A drop-off day from the schedule, then the schedule without it.
    expect(statusOf({ date: MON, ...mondayDropOff })).toBe('D');
    expect(statusOf({ date: MON })).toBe('P');
    // A drop-off set by hand covers its own date only.
    expect(statusOf({ date: TUE, override: { status: 'D' } })).toBe('D');
    expect(statusOf({ date: NEXT_MON })).toBe('P');
    // Absent on a drop-off day, then the absence ends: a drop-off again, then a pickup.
    const away: Rule = { ruleType: 'Student Temporary Absence', targetType: 'student' };
    expect(statusOf({ date: MON, ...mondayDropOff, rules: [away] })).toBe('A');
  });

  it('cancels an extra pickup set by hand when a closure covers it', () => {
    const closed = {
      date: WED,
      ...wednesdayOff,
      rules: [closure],
      override: { status: 'E' as const },
    };
    expect(statusOf(closed)).toBe('N');
    expect(statusOf({ ...closed, rules: [] })).toBe('E');
  });

  it('marks absent only on a scheduled day, picked up or dropped off', () => {
    expect(
      ['P', 'D', 'N', 'E', 'A', 'ED'].filter((status) => canMarkAbsent(status as 'P'))
    ).toEqual(['P', 'D']);
    const away: Rule = { ruleType: 'Student Temporary Absence', targetType: 'student' };
    expect(statusOf({ date: MON, ...mondayDropOff, rules: [away] })).toBe('A');
    // An early dismissal is still a scheduled day underneath.
    expect(attend({ date: MON, rules: [early] }).scheduledStatus).toBe('P');
  });

  it('12: a manual absence stays', () => {
    const result = attend({ date: MON, override: { status: 'A' } });
    expect(result).toMatchObject({ status: 'A', isManualOverride: true });
  });

  it('13: a drop-off day is absent only while the closure lasts', () => {
    const rules = [{ ...closure, startDate: MON, endDate: FRI }];
    expect(statusOf({ date: MON, ...mondayDropOff, rules })).toBe('A');
    expect(statusOf({ date: NEXT_MON, ...mondayDropOff, rules })).toBe('D');
  });

  it('21: early dismissal does not change a drop-off day', () => {
    expect(statusOf({ date: MON, ...mondayDropOff, rules: [early] })).toBe('D');
  });

  it('22: an extra pickup before the first pickup day', () => {
    const student = { firstPickupDate: NEXT_MON };
    const result = attend({ date: WED, student, ...wednesdayOff, rules: [extra] });
    expect(result).toMatchObject({ status: 'N', reason: `Starts ${NEXT_MON}` });
  });

  it('23: a manual P on a closure keeps P and warns', () => {
    const result = attend({ date: MON, override: { status: 'P' }, rules: [closure] });
    expect(result.status).toBe('P');
    expect(result.warnings).toEqual([expect.stringContaining('School-Specific Holiday')]);
  });

  it('24: a switch and an extra pickup on the same day off', () => {
    const scenario = { ...wednesdayOff, rules: [switchDays, extra] };
    expect(statusOf({ date: WED, ...scenario })).toBe('E');
    expect(statusOf({ date: MON, ...scenario })).toBe('A');
  });
});

describe('every other week', () => {
  it("counts 7-day blocks from the rule's start date, not calendar weeks", () => {
    const rule: Rule = {
      ruleType: 'Attends Every Other Week',
      startDate: '2026-12-04', // a Friday
      endDate: '2027-06-30',
      daysOfWeek: ['Mon'],
      startWeek: 'Present',
    };
    expect(statusOf({ date: '2026-12-07', rules: [rule] })).toBe('P');
    expect(statusOf({ date: '2026-12-14', rules: [rule] })).toBe('A');
  });

  it('does nothing without a start week', () => {
    expect(statusOf({ date: MON, rules: [{ ruleType: 'Attends Every Other Week' }] })).toBe('P');
  });
});

describe('rule targets', () => {
  it.each([
    'District-Wide Break',
    'District Pro-D Day',
    'School-Specific Holiday',
    'School Pro-D Day',
    'Student Temporary Absence',
    'Student Recurring Schedule',
  ] as const)('%s works for everyone, a school or a child', (ruleType) => {
    for (const targetType of ['all', 'school', 'student'] as const) {
      expect(statusOf({ date: MON, rules: [{ ruleType, targetType }] })).toBe('A');
    }
  });

  const ignored: [string, Rule][] = [
    ['another school', { targetType: 'school', targetSchoolId: 'school-2' }],
    ['another child', { targetType: 'student', targetStudentId: 'student-2' }],
    ['another weekday', { daysOfWeek: ['Tue'] }],
    ['dates already past', { startDate: '2026-09-01', endDate: '2026-10-04' }],
    ['dates still to come', { startDate: TUE }],
    ['a switched-off rule', { isActive: false }],
    ['a malformed switch', { ...switchDays, switchFromTo: 'Monday>Wed' }],
  ];
  it.each(ignored)('ignores %s', (_label, rule) => {
    expect(statusOf({ date: MON, rules: [rule] })).toBe('P');
  });

  it('includes the first and last day', () => {
    const rules = [{ startDate: MON, endDate: TUE }];
    expect([MON, TUE, WED].map((date) => statusOf({ date, rules }))).toEqual(['A', 'A', 'P']);
  });

  it('records the rules that decided the status', () => {
    expect(attend({ date: MON, rules: [early, closure] }).appliedRules).toEqual(['rule-2']);
  });
});

describe('outside the program', () => {
  it.each([
    ['a weekend', { date: SAT }, 'Weekend'],
    ['no schedule', { date: MON, enrollment: null }, 'No schedule for this date'],
    [
      'after the last day',
      { date: MON, enrollment: { endDate: '2026-10-04' } },
      'No schedule for this date',
    ],
    [
      'before the schedule starts',
      { date: MON, enrollment: { startDate: TUE } },
      'No schedule for this date',
    ],
  ])('%s is N, whatever was set by hand', (_label, scenario, reason) => {
    const result = attend({ ...scenario, override: { status: 'P' } });
    expect(result).toMatchObject({ status: 'N', reason, dismissalTime: null });
  });

  it('starts on the first pickup day itself', () => {
    expect(statusOf({ date: MON, student: { firstPickupDate: MON } })).toBe('P');
  });

  it.each(['pending', 'former'] as const)('leaves out a %s child', (status) => {
    expect(computeAttendance(makeInput({ date: MON, student: { status } }))).toEqual([]);
  });
});

describe('early dismissal', () => {
  it('reaches an extra day', () => {
    expect(statusOf({ date: WED, ...wednesdayOff, rules: [extra, early] })).toBe('ED');
  });

  it('does not affect a day off', () => {
    expect(statusOf({ date: WED, ...wednesdayOff, rules: [early] })).toBe('N');
  });
});

describe('boosters', () => {
  it.each([
    ['the day before a 9th birthday', '2017-10-06', true],
    ['a 9th birthday', '2017-10-05', false],
    ['no birth date', null, false],
  ])('%s', (_label, dateOfBirth, expected) => {
    expect(attend({ date: MON, student: { dateOfBirth } }).needsBooster).toBe(expected);
  });

  it('follows the age setting, also for a manual status', () => {
    const settings = { boosterAge: 10 };
    const scenario = { date: MON, student: { dateOfBirth: '2017-10-05' }, settings };
    expect(attend(scenario).needsBooster).toBe(true);
    expect(attend({ ...scenario, override: {} }).needsBooster).toBe(true);
  });
});
