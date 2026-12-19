import { freeSeats } from '../room';

const van = (kids_seats: number, more: object = {}) => ({
  kids_seats,
  is_active: true,
  is_automatic: true,
  is_walking: false,
  ...more,
});
const rider = (student_id: string, contract_days: string[], more: object = {}) => ({
  student_id,
  start_date: '2026-09-01',
  end_date: null,
  contract_days,
  drop_off_days: [] as string[],
  ...more,
});

describe('freeSeats', () => {
  it('counts the vans every day starts with, less the children picked up that weekday', () => {
    const free = freeSeats(
      [van(6), van(4), van(10, { is_walking: true }), van(8, { is_automatic: false })],
      [
        rider('a', ['Mon', 'Tue']),
        // Two overlapping schedules for one child take one seat.
        rider('b', ['Mon']),
        rider('b', ['Mon', 'Wed']),
        // Driven home only on Tuesday: no school pickup that day.
        rider('c', ['Tue'], { drop_off_days: ['Tue'] }),
        // Not started yet, and already over.
        rider('d', ['Mon'], { start_date: '2027-01-04' }),
        rider('e', ['Mon'], { end_date: '2026-10-01' }),
      ],
      '2026-12-18'
    );
    expect(free).toEqual({ Mon: 8, Tue: 9, Wed: 9, Thu: 10, Fri: 10 });
  });
});
