import { buildSeatTemplate } from '../seat-template';

const stop = {
  id: 'stop-1',
  student_id: 'student-1',
  seat_number: 2,
  student_name_snapshot: 'Student Alpha',
  school_name_snapshot: 'Example School',
  school_address_snapshot: null,
  needs_booster: true,
  stop_order: '1',
  responsible_staff_id: null,
  responsible_staff_name_snapshot: null,
  dismissal_time_snapshot: '15:00:00',
};

function occupied(kidsSeats: number, seats: number[]) {
  const stops = seats.map((seat) => ({ ...stop, id: `stop-${seat}`, seat_number: seat }));
  return buildSeatTemplate(kidsSeats, stops).map((seat) => seat.occupant?.stopId ?? '-');
}

describe('buildSeatTemplate', () => {
  it('shows every seat, empty or not', () => {
    expect(occupied(3, [2])).toEqual(['-', 'stop-2', '-']);
  });

  it('shows every seated child, even one beyond the vehicle', () => {
    expect(occupied(2, [1, 4])).toEqual(['stop-1', '-', '-', 'stop-4']);
    expect(occupied(0, [1])).toEqual(['stop-1']);
  });

  it('shows nothing without a vehicle or children', () => {
    expect(occupied(0, [])).toEqual([]);
  });
});
