import { summarizeTrips } from '../today-routes';

const route = (id: string, vehicle: string) => ({
  id,
  run_number: 1,
  vehicle_name_snapshot: vehicle,
  trip_label: null,
  driver_name_snapshot: 'Driver One',
  helper_name_snapshot: null,
});

const seat = (n: number, school: string, routeId = 'r1', vehicle = 'Van') => ({
  student_id: `kid-${n}`,
  seat_number: n,
  student_name_snapshot: `Kid ${n}`,
  school_name_snapshot: school,
  dismissal_time_snapshot: '15:00:00',
  asp_routes: route(routeId, vehicle),
});

describe('summarizeTrips', () => {
  it('lists each trip with its schools in seat order and their children together', () => {
    const trips = summarizeTrips([
      seat(3, 'School B'),
      seat(1, 'School A'),
      seat(2, 'School A'),
      seat(1, 'School C', 'r2', 'Car'),
    ]);
    expect(trips.map((trip) => trip.name)).toEqual(['Car', 'Van']);
    expect(trips[1]?.stops).toEqual([
      { school: 'School A', time: '15:00:00', children: ['Kid 1', 'Kid 2'], notComing: [] },
      { school: 'School B', time: '15:00:00', children: ['Kid 3'], notComing: [] },
    ]);
    expect(trips[1]?.driver).toBe('Driver One');
  });

  it('sets apart a seated child who should not be on the route', () => {
    const [trip] = summarizeTrips(
      [seat(1, 'School A'), seat(2, 'School A')],
      new Map([['kid-2', 'Absent']])
    );
    expect(trip?.stops).toEqual([
      {
        school: 'School A',
        time: '15:00:00',
        children: ['Kid 1'],
        notComing: [{ name: 'Kid 2', reason: 'Absent' }],
      },
    ]);
  });
});
