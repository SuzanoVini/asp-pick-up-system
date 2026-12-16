import type { CalendarRule } from '@/asp/_lib/engine/types';
import { type DayFacts, describeRule, summarizeChild } from '../rule-summary';

const TODAY = '2026-12-15';
const WEEK = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'];

function rule(overrides: Partial<CalendarRule>): CalendarRule {
  return {
    id: 'rule',
    ruleType: 'Student Temporary Absence',
    targetType: 'student',
    targetStudentId: 'kid',
    targetSchoolId: null,
    startDate: TODAY,
    endDate: TODAY,
    daysOfWeek: null,
    switchFromTo: null,
    startWeek: null,
    earlyDismissalTime: null,
    isActive: true,
    ...overrides,
  };
}

const say = (overrides: Partial<CalendarRule>) => describeRule(rule(overrides), TODAY, TODAY);

describe('describeRule', () => {
  it('says absences in plain words', () => {
    expect(say({})).toBe('Absent today only');
    expect(say({ startDate: '2026-12-17', endDate: '2026-12-17' })).toBe('Absent on Thu, Dec 17');
    expect(say({ startDate: '2026-12-21', endDate: '2027-01-04' })).toBe(
      'Absent from Dec 21 to Jan 4'
    );
    expect(
      say({ daysOfWeek: ['Mon', 'Wed'], startDate: '2026-12-01', endDate: '2027-01-04' })
    ).toBe('Absent Mondays and Wednesdays, from Dec 1 to Jan 4');
  });

  it('says closures, switches, extras and early pick-ups', () => {
    expect(
      say({
        ruleType: 'District-Wide Break',
        targetType: 'all',
        startDate: '2026-12-21',
        endDate: '2027-01-04',
      })
    ).toBe('Break, closed from Dec 21 to Jan 4');
    expect(
      say({ ruleType: 'Temporary Day Switch', switchFromTo: 'Mon>Wed', endDate: '2026-12-18' })
    ).toBe('Monday moved to Wednesday from Dec 15 to Dec 18');
    expect(say({ ruleType: 'Extra Pickup Day' })).toBe('Extra pick-up today only');
    expect(say({ ruleType: 'Early Dismissal', earlyDismissalTime: '13:30:00' })).toBe(
      'Early pick-up at 1:30 PM today only'
    );
  });
});

describe('summarizeChild', () => {
  const child = { id: 'kid', schoolId: 'school' };
  const day = (date: string, extra: Partial<DayFacts> = {}): DayFacts => ({
    date,
    scheduled: 'P',
    applied: [],
    status: 'P',
    setByHand: false,
    ...extra,
  });
  const base = { child, date: TODAY, today: TODAY, setByHand: null };

  it('lists only the rules the engine used this week, and what was set by hand', () => {
    const rules = [
      rule({ id: 'mine' }),
      // In the week's dates but on no day of it: never used, so not listed.
      rule({
        id: 'monday-only',
        startDate: '2026-12-18',
        endDate: '2026-12-18',
        daysOfWeek: ['Mon'],
      }),
      rule({
        id: 'school',
        ruleType: 'School Pro-D Day',
        targetType: 'school',
        targetSchoolId: 'school',
        startDate: '2026-12-18',
        endDate: '2026-12-18',
      }),
    ];
    const week = WEEK.map((date) =>
      day(date, { applied: date === TODAY ? ['mine'] : date === '2026-12-18' ? ['school'] : [] })
    );
    expect(summarizeChild({ ...base, rules, week, setByHand: 'E' })).toEqual([
      'Extra pick-up today, set by hand',
      'Absent today only',
      'School Pro-D day, closed on Fri, Dec 18',
    ]);
    expect(summarizeChild({ ...base, rules: [], week })).toEqual([]);
  });

  it('says an absence on an extra day cancels the extra', () => {
    const week = WEEK.map((date) =>
      day(date, date === TODAY ? { scheduled: 'E', status: 'N', applied: ['away', 'extra'] } : {})
    );
    const rules = [rule({ id: 'away' }), rule({ id: 'extra', ruleType: 'Extra Pickup Day' })];
    expect(summarizeChild({ ...base, rules, week })).toEqual([
      'Extra pick-up cancelled today only',
    ]);
  });

  it('words every-other-week from the days it covers, even when the block turns mid-week', () => {
    const everyOther = (startDate: string, daysOfWeek: CalendarRule['daysOfWeek']) =>
      rule({
        ruleType: 'Attends Every Other Week',
        startDate,
        endDate: '2027-06-30',
        startWeek: 'Present',
        daysOfWeek,
      });
    const week = WEEK.map((date) => day(date));
    expect(summarizeChild({ ...base, rules: [everyOther('2026-12-14', ['Mon'])], week })).toEqual([
      'Present this week - every other Monday',
    ]);
    expect(summarizeChild({ ...base, rules: [everyOther('2026-12-07', ['Mon'])], week })).toEqual([
      'Absent this week - every other Monday',
    ]);
    // Blocks of 7 days from Tuesday, Dec 1: Monday ends an absent block, Tuesday starts a present one.
    expect(summarizeChild({ ...base, rules: [everyOther('2026-12-01', null)], week })).toEqual([
      'Absent Mon, present Tue, Wed, Thu, Fri - every other week',
    ]);
    // Not scheduled, or set by hand: the rule decides nothing that day.
    const off = WEEK.map((date) =>
      day(date, { scheduled: date === '2026-12-14' ? 'N' : 'P', setByHand: date !== '2026-12-14' })
    );
    expect(
      summarizeChild({ ...base, rules: [everyOther('2026-12-14', ['Mon'])], week: off })
    ).toEqual([]);
  });
});
