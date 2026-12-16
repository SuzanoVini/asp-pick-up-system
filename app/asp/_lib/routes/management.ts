import type {
  ManagedRouteRow,
  ManagedStopRow,
  ManagedVehicleRow,
  RoutePlanStudentRow,
  StaffOnDate,
} from './management-types';
import { validateReadiness } from './readiness';
import { buildSeatTemplate } from './seat-template';
import { nameTrips } from './trip-names';
import type { ReadinessCheckName, RouteStop, VehicleRoute } from './types';

export function isRoutablePlanStudent(student: RoutePlanStudentRow): boolean {
  return (
    (student.attendance_status === 'P' ||
      student.attendance_status === 'E' ||
      student.attendance_status === 'ED') &&
    student.drop_off_only === false &&
    student.school_id !== null
  );
}

export function toVehicleRoute(
  route: ManagedRouteRow,
  stops: readonly ManagedStopRow[],
  capacity: { kids_seats: number; booster_seats: number; is_walking?: boolean } | null,
  staffSnapshots: { driver_name: string | null; helper_name: string | null }
): VehicleRoute {
  const isUnassigned = route.vehicle_id === null;
  const mappedStops: RouteStop[] = [...stops]
    .sort((a, b) => a.order_index - b.order_index)
    .map((stop) => ({
      id: stop.id,
      routeId: stop.route_id,
      studentId: stop.student_id,
      schoolId: stop.school_id,
      seatNumber: stop.seat_number,
      orderIndex: stop.order_index,
      distanceFromPrevKm: stop.distance_from_prev_km,
      durationFromPrevMin: stop.duration_from_prev_min,
      needsBooster: stop.needs_booster,
      studentNameSnapshot: stop.student_name_snapshot,
      schoolNameSnapshot: stop.school_name_snapshot,
      schoolAddressSnapshot: stop.school_address_snapshot,
      dismissalTimeSnapshot: stop.dismissal_time_snapshot,
      responsibleStaffId: stop.responsible_staff_id,
      stopOrder: stop.stop_order,
      responsibleStaffNameSnapshot: stop.responsible_staff_name_snapshot,
    }));

  return {
    id: route.id,
    date: route.date,
    vehicleId: route.vehicle_id ?? '',
    vehicleName: isUnassigned
      ? 'Unassigned vehicle'
      : (route.vehicle_name_snapshot ?? 'Unassigned vehicle'),
    status: route.status,
    totalDistanceKm: route.total_distance_km,
    driverName: staffSnapshots.driver_name,
    helperName: staffSnapshots.helper_name,
    stops: mappedStops,
    kidsSeats: isUnassigned ? 0 : (capacity?.kids_seats ?? 0),
    boosterSeats: isUnassigned ? 0 : (capacity?.booster_seats ?? 0),
    assignedCount: mappedStops.length,
    // Nobody needs a booster to walk.
    boosterRequiredCount: capacity?.is_walking
      ? 0
      : mappedStops.filter((stop) => stop.needsBooster).length,
  };
}

export function buildReadinessInput(
  date: string,
  routes: VehicleRoute[],
  students: readonly RoutePlanStudentRow[]
) {
  return {
    date,
    routes,
    allRoutableStudentIds: students
      .filter(isRoutablePlanStudent)
      .map((student) => student.student_id),
  };
}

/** Names of anyone on a trip who isn't working that day. */
function findAbsent(
  route: ManagedRouteRow,
  stops: readonly ManagedStopRow[],
  staff: ReadonlyMap<string, StaffOnDate>
) {
  const nameIfAbsent = (id: string | null) => {
    const member = staff.get(id ?? '');
    return member && !member.isWorking ? [member.name] : [];
  };
  const others = [route.helper_staff_id, ...stops.map((stop) => stop.responsible_staff_id)];
  return {
    absentDriver: nameIfAbsent(route.driver_staff_id)[0] ?? null,
    absentStaff: [...new Set(others.flatMap(nameIfAbsent))],
  };
}

interface RouteManagementInput {
  date: string;
  plan: { status: 'draft' | 'finalized' } | null;
  /** A day before this one shows the names saved on the day, not today's. */
  today?: string;
  routes: readonly ManagedRouteRow[];
  stops: readonly ManagedStopRow[];
  students: readonly RoutePlanStudentRow[];
  vehicles: readonly ManagedVehicleRow[];
  staff: readonly StaffOnDate[];
  /** Comma-separated names for a vehicle's first trip, second trip and so on. */
  tripLabels: string;
  missingBirthDates?: string[];
  blockingWarnings?: readonly ReadinessCheckName[];
  /** Seated children who should not be on the route, from the day's attendance as it stands now. */
  notComing?: ReadonlyMap<string, string>;
}

export function buildRouteManagementView(input: RouteManagementInput) {
  const vehicles = new Map(input.vehicles.map((vehicle) => [vehicle.id, vehicle]));
  const staff = new Map(input.staff.map((member) => [member.id, member]));

  const trips = nameTrips(input.routes, input.tripLabels).map((route) => {
    const stops = input.stops.filter((stop) => stop.route_id === route.id);
    const vehicle = vehicles.get(route.vehicle_id ?? '') ?? null;
    const isFrozen = input.plan?.status === 'finalized' || route.status === 'completed';
    const isPast = input.today !== undefined && input.date < input.today;
    const staffName = (id: string | null, snapshot: string | null) =>
      (isFrozen || isPast ? snapshot : staff.get(id ?? '')?.name) ?? null;
    const summary = toVehicleRoute(route, stops, vehicle, {
      driver_name: staffName(route.driver_staff_id, route.driver_name_snapshot),
      helper_name: staffName(route.helper_staff_id, route.helper_name_snapshot),
    });
    return {
      ...summary,
      ...findAbsent(route, stops, staff),
      vehicleName: route.name,
      vehicle: route.vehicle_id ? route.vehicle_name_snapshot : null,
      plate: route.plate_number_snapshot,
      label: route.label,
      tripCount: route.tripCount,
      typedLabel: route.trip_label,
      notes: route.trip_notes,
      driverId: route.driver_staff_id,
      helperId: route.helper_staff_id,
      /** Chosen by hand, rather than following the seats. */
      pinned: { driver: route.driver_is_manual, helper: route.helper_is_manual },
      isWalking: vehicle?.is_walking ?? false,
      isEditable: !isFrozen,
      seats: buildSeatTemplate(vehicle?.kids_seats ?? 0, stops, input.notComing),
    };
  });

  const assignedStudentIds = new Set(input.stops.map((stop) => stop.student_id));
  const routable = input.students.filter(isRoutablePlanStudent);
  const unroutedStudents = routable
    .filter((student) => !assignedStudentIds.has(student.student_id))
    .map((student) => ({
      id: student.student_id,
      name: student.student_name_snapshot,
      schoolId: student.school_id as string,
      schoolName: student.school_name_snapshot,
      needsBooster: student.needs_booster,
    }));

  return {
    trips,
    unroutedStudents,
    routableCount: routable.length,
    readiness: validateReadiness({
      ...buildReadinessInput(input.date, trips, input.students),
      ...(input.notComing ? { notComing: input.notComing } : {}),
      missingBirthDates: input.missingBirthDates ?? [],
      blockingWarnings: input.blockingWarnings ?? [],
    }),
  };
}

export type RouteManagementView = ReturnType<typeof buildRouteManagementView>;
export type TripView = RouteManagementView['trips'][number];
export type UnroutedStudent = RouteManagementView['unroutedStudents'][number];
