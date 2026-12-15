import { weekDays } from '../loadAttendanceWeek';

jest.mock('@/asp/_lib/supabase/server', () => ({ createClient: jest.fn() }));

describe('weekDays', () => {
  it('gives Monday to Friday of the week a date falls in', () => {
    const week = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'];
    expect(weekDays('2026-12-15')).toEqual(week);
    expect(weekDays('2026-12-14')).toEqual(week);
    // Sunday belongs to the week before.
    expect(weekDays('2026-12-20')).toEqual(week);
  });
});
