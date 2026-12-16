import { isoDateSchema } from '@/asp/_lib/schemas/route-management-schemas';
import { buildRouteManagementView, isRoutablePlanStudent } from '../management';
import { worksOn } from '../staff-days';
import { nameTrips } from '../trip-names';
import { makeRoute, makeStaff, makeStop, makeStudent, makeVehicle } from './helpers/fixtures';

type Input = Parameters<typeof buildRouteManagementView>[0];

function build(overrides: Partial<Input> = {}) {
  return buildRouteManagementView({
    date: '2026-10-05',
    plan: { status: 'draft' },
    routes: [makeRoute()],
    stops: [makeStop()],
    students: [makeStudent()],
    vehicles: [makeVehicle()],
    staff: [makeStaff()],
    tripLabels: '',
    ...overrides,
  });
}

function failed(view: ReturnType<typeof build>, severity: string) {
  const { checks } = view.readiness;
  return checks.filter((c) => !c.passed && c.severity === severity).map((c) => c.name);
}

describe('buildRouteManagementView', () => {
  it('lists children still to seat', () => {
    const students = [
      makeStudent(),
      makeStudent({ student_id: 'student-2', student_name_snapshot: 'Student Two' }),
      makeStudent({ student_id: 'student-3', attendance_status: 'A' }),
    ];
    const view = build({ students });
    expect(view.unroutedStudents.map((student) => student.name)).toEqual(['Student Two']);
    expect(view.routableCount).toBe(2);
  });

  it('flags a seated child the plan still counts but the day says is not coming', () => {
    // The plan's saved copy says P (it stops updating once trips are sent); the day now says absent.
    const view = build({ notComing: new Map([['student-1', 'Absent']]) });
    expect(view.trips[0]?.seats[0]?.occupant?.notComing).toBe('Absent');
    expect(failed(view, 'blocker')).toContain('absent_seated');
    const check = view.readiness.checks.find((c) => c.name === 'absent_seated');
    expect(check?.message).toBe('Seated but should not be: Student One (Absent)');
  });

  it('shows a child seated beyond the vehicle, and blocks', () => {
    const view = build({
      stops: [makeStop({ seat_number: 2 })],
      vehicles: [makeVehicle({ kids_seats: 0 })],
    });
    expect(view.trips[0]?.seats[1]?.occupant?.name).toBe('Student One');
    expect(failed(view, 'blocker')).toContain('over_capacity');
  });

  it("uses the trip's own driver, not the vehicle's", () => {
    const view = build({
      routes: [
        makeRoute({ driver_staff_id: 'staff-1' }),
        makeRoute({ id: 'route-2', run_number: 2, driver_staff_id: 'staff-2' }),
      ],
      staff: [makeStaff(), makeStaff({ id: 'staff-2', name: 'Driver Two' })],
    });
    expect(view.trips.map((trip) => trip.driverName)).toEqual(['Driver One', 'Driver Two']);
  });

  it('keeps the names saved on a finished trip', () => {
    const route = makeRoute({
      status: 'completed',
      driver_staff_id: 'staff-1',
      driver_name_snapshot: 'Earlier Name',
    });
    expect(build({ routes: [route] }).trips[0]).toMatchObject({
      driverName: 'Earlier Name',
      isEditable: false,
    });
  });

  it('blocks a driver who is not working, and warns about anyone else', () => {
    const staff = [makeStaff({ isWorking: false })];
    const driving = build({ staff, routes: [makeRoute({ driver_staff_id: 'staff-1' })] });
    expect(failed(driving, 'blocker')).toEqual(['absent_driver']);

    const responsible = build({ staff, stops: [makeStop({ responsible_staff_id: 'staff-1' })] });
    expect(failed(responsible, 'warning')).toContain('absent_staff');
  });

  it('asks for no boosters on foot', () => {
    const stops = [makeStop({ needs_booster: true })];
    const vehicle = { booster_seats: 0 };
    const driven = build({ stops, vehicles: [makeVehicle(vehicle)] });
    expect(failed(driven, 'warning')).toContain('booster_shortage');
    const walked = build({ stops, vehicles: [makeVehicle({ ...vehicle, is_walking: true })] });
    expect(failed(walked, 'warning')).not.toContain('booster_shortage');
  });
});

describe('nameTrips', () => {
  const second = makeRoute({ id: 'route-2', run_number: 3 });
  const car = makeRoute({
    id: 'route-3',
    run_number: 2,
    vehicle_id: 'vehicle-2',
    vehicle_name_snapshot: 'Car',
  });

  function names(routes: Parameters<typeof nameTrips>[0], labels: string) {
    return nameTrips(routes, labels).map((trip) => trip.name);
  }

  it("keeps a vehicle's trips together and labels them only when there are several", () => {
    const routes = [makeRoute(), car, second];
    expect(names(routes, 'Early, Late')).toEqual(['Van One (Early)', 'Van One (Late)', 'Car']);
    expect(names(routes, 'Early')).toEqual(['Van One (Early)', 'Van One (Trip 2)', 'Car']);
  });

  it("prefers a trip's own label", () => {
    expect(names([makeRoute({ trip_label: 'Walkers' })], 'Early')).toEqual(['Van One (Walkers)']);
  });

  it('keeps trips without a vehicle apart', () => {
    const noVehicle = { vehicle_id: null, vehicle_name_snapshot: null };
    const routes = [makeRoute(noVehicle), makeRoute({ ...noVehicle, id: 'route-2' })];
    expect(names(routes, 'Early')).toEqual(['No vehicle', 'No vehicle']);
  });
});

describe('worksOn', () => {
  const monday = '2026-10-05';
  const staff = { is_active: true, standing_days: ['Mon'] };

  const works = (date: string, exception?: boolean) => worksOn(staff, date, exception);

  it('follows the usual week, except where a date says otherwise', () => {
    expect(works(monday)).toBe(true);
    expect(works('2026-10-06')).toBe(false);
    expect(works('2026-10-04')).toBe(false);
    expect(works(monday, false)).toBe(false);
    expect(works('2026-10-06', true)).toBe(true);
  });

  it('is never true after leaving', () => {
    expect(worksOn({ ...staff, is_active: false }, monday, true)).toBe(false);
  });
});

describe('isRoutablePlanStudent', () => {
  it.each(['P', 'E', 'ED'] as const)('collects %s', (status) => {
    expect(isRoutablePlanStudent(makeStudent({ attendance_status: status }))).toBe(true);
  });

  it('does not collect anyone absent or without a school', () => {
    expect(isRoutablePlanStudent(makeStudent({ attendance_status: 'A' }))).toBe(false);
    expect(isRoutablePlanStudent(makeStudent({ school_id: null }))).toBe(false);
  });
});

it.each([
  ['0000-01-01', false],
  ['2026-02-28', true],
  ['2026-02-31', false],
  ['2026-2-3', false],
])('isoDateSchema: %s is %s', (value, expected) => {
  expect(isoDateSchema.safeParse(value).success).toBe(expected);
});
