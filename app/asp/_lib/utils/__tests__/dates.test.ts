import {
  addDays,
  ageOn,
  daysBetween,
  formatInTimeZone,
  todayInTimeZone,
  weekdayOf,
} from '../dates';

describe('todayInTimeZone', () => {
  // 2026-07-10T02:30:00Z is still 2026-07-09 in Vancouver (UTC-7 in July)
  const lateEveningUtc = new Date('2026-07-10T02:30:00Z');

  test('returns the previous calendar day for a timezone behind UTC', () => {
    expect(todayInTimeZone('America/Vancouver', lateEveningUtc)).toBe('2026-07-09');
  });

  test('returns the UTC date for UTC', () => {
    expect(todayInTimeZone('UTC', lateEveningUtc)).toBe('2026-07-10');
  });

  test('falls back to the UTC date for an invalid timezone', () => {
    expect(todayInTimeZone('Not/AZone', lateEveningUtc)).toBe('2026-07-10');
  });
});

describe('calendar dates', () => {
  test('finds the weekday, and none on a weekend', () => {
    expect(weekdayOf('2026-10-05')).toBe('Mon');
    expect(weekdayOf('2026-10-09')).toBe('Fri');
    expect(weekdayOf('2026-10-10')).toBeNull();
    expect(weekdayOf('2026-10-11')).toBeNull();
  });

  test('counts and adds days across a clock change', () => {
    expect(daysBetween('2027-03-08', '2027-03-15')).toBe(7);
    expect(addDays('2027-03-13', 2)).toBe('2027-03-15');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  test('counts age in whole years', () => {
    expect(ageOn('2017-10-06', '2026-10-05')).toBe(8);
    expect(ageOn('2017-10-06', '2026-10-06')).toBe(9);
  });
});

describe('formatInTimeZone', () => {
  // Regina keeps UTC-6 all year, so the expected text doesn't hang on time zone rule updates.
  const exported = '2026-12-18T20:42:00Z';

  test('shows the moment on the program clock, not the server one', () => {
    expect(formatInTimeZone(exported, 'America/Regina')).toBe('Dec 18, 2026, 2:42 PM');
    expect(formatInTimeZone(exported, 'America/Regina', false)).toBe('Dec 18, 2:42 PM');
  });

  test('falls back to UTC for an unknown time zone', () => {
    expect(formatInTimeZone(exported, 'Not/AZone')).toBe('Dec 18, 2026, 8:42 PM');
  });
});
