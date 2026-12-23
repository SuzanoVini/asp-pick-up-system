import type {
  ManagedRouteRow,
  ManagedStopRow,
  ManagedVehicleRow,
  RoutePlanStudentRow,
  StaffOnDate,
} from '../../management-types';

const saved = { created_at: '', updated_at: '', created_by: null, updated_by: null };

export function makeStudent(overrides: Partial<RoutePlanStudentRow> = {}): RoutePlanStudentRow {
  return {
    ...saved,
    id: 'plan-student-1',
    plan_id: 'plan-1',
    student_id: 'student-1',
    school_id: 'school-1',
    attendance_status: 'P',
    dismissal_time: '15:00:00',
    drop_off_only: false,
    needs_booster: false,
    student_name_snapshot: 'Student One',
    school_name_snapshot: 'School One',
    ...overrides,
  };
}

export function makeRoute(overrides: Partial<ManagedRouteRow> = {}): ManagedRouteRow {
  return {
    ...saved,
    id: 'route-1',
    plan_id: 'plan-1',
    date: '2026-10-05',
    vehicle_id: 'vehicle-1',
    run_number: 1,
    status: 'draft',
    total_distance_km: null,
    vehicle_name_snapshot: 'Van One',
    plate_number_snapshot: 'TEST-1',
    driver_staff_id: null,
    driver_name_snapshot: null,
    helper_staff_id: null,
    helper_name_snapshot: null,
    driver_is_manual: false,
    helper_is_manual: false,
    trip_label: null,
    trip_notes: null,
    exported_at: null,
    exported_by: null,
    ...overrides,
  };
}

export function makeStop(overrides: Partial<ManagedStopRow> = {}): ManagedStopRow {
  return {
    ...saved,
    id: 'stop-1',
    route_id: 'route-1',
    student_id: 'student-1',
    school_id: 'school-1',
    seat_number: 1,
    order_index: 1,
    stop_order: null,
    distance_from_prev_km: null,
    duration_from_prev_min: null,
    needs_booster: false,
    student_name_snapshot: 'Student One',
    school_name_snapshot: 'School One',
    school_address_snapshot: '1 School Way',
    dismissal_time_snapshot: '14:30:00',
    responsible_staff_id: null,
    responsible_staff_name_snapshot: null,
    ...overrides,
  };
}

export function makeVehicle(overrides: Partial<ManagedVehicleRow> = {}): ManagedVehicleRow {
  return {
    ...saved,
    id: 'vehicle-1',
    name: 'Van One',
    total_seats: 5,
    kids_seats: 3,
    booster_seats: 1,
    license_plate: 'TEST-1',
    is_active: true,
    is_walking: false,
    is_automatic: true,
    sort_order: 0,
    default_driver_id: null,
    default_helper_id: null,
    in_use_from: null,
    in_use_until: null,
    seats_change_on: null,
    next_kids_seats: null,
    next_booster_seats: null,
    ...overrides,
  };
}

export function makeStaff(overrides: Partial<StaffOnDate> = {}): StaffOnDate {
  return {
    id: 'staff-1',
    name: 'Driver One',
    capabilities: ['driver'],
    isWorking: true,
    ...overrides,
  };
}
