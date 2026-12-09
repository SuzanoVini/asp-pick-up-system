import { dailyCheckRows } from '../rows';

const result = (studentId: string, status: string) =>
  ({ studentId, status, dismissalTime: '15:00' }) as never;

describe('dailyCheckRows', () => {
  it('lists everyone by school, with their seat', () => {
    const rows = dailyCheckRows({
      results: [result('b', 'P'), result('a', 'A'), result('c', 'N')],
      students: [
        { id: 'a', name: 'Student A', school_id: 's2' },
        { id: 'b', name: 'Student B', school_id: 's1' },
        { id: 'c', name: 'Student C', school_id: 's1' },
      ] as never,
      schools: [
        { id: 's1', name: 'School One' },
        { id: 's2', name: 'School Two' },
      ] as never,
      seats: [
        {
          student_id: 'b',
          seat_number: 2,
          responsible_staff_name_snapshot: 'Staff One',
          asp_routes: { vehicle_name_snapshot: 'Van One', trip_label: '2nd Group' },
        },
      ] as never,
    });
    expect(rows.map((row) => [row.name, row.trip, row.seat, row.responsible])).toEqual([
      ['Student B', 'Van One 2nd Group', 2, 'Staff One'],
      ['Student C', '', '', ''],
      ['Student A', '', '', ''],
    ]);
  });
});
