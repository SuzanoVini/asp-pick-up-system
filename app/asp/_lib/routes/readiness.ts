import type { ReadinessCheck, ReadinessCheckName, ReadinessResult, VehicleRoute } from './types';

interface ReadinessInput {
  routes: VehicleRoute[];
  allRoutableStudentIds: string[];
  date: string;
  /** Seated children with no birth date, so nobody knows if they need a booster. */
  missingBirthDates?: string[];
  /** Warnings the owner made stop an export too. */
  blockingWarnings?: readonly ReadinessCheckName[];
  /** Seated children who should not be on the route, by why, from the day as it stands now. */
  notComing?: ReadonlyMap<string, string>;
}

function checkUnroutedStudents(
  routes: VehicleRoute[],
  allRoutableStudentIds: string[]
): ReadinessCheck {
  const routedIds = new Set(routes.flatMap((r) => r.stops.map((s) => s.studentId)));
  const unrouted = allRoutableStudentIds.filter((id) => !routedIds.has(id));
  return {
    name: 'unrouted_students',
    severity: 'blocker',
    passed: unrouted.length === 0,
    message:
      unrouted.length === 0
        ? 'All students assigned'
        : `${unrouted.length} student(s) not assigned to any vehicle`,
  };
}

function checkAbsentSeated(
  routes: VehicleRoute[],
  routableIds: string[],
  notComing: ReadonlyMap<string, string>
): ReadinessCheck {
  const routable = new Set(routableIds);
  const seated = routes.flatMap((r) =>
    r.stops.filter((s) => !routable.has(s.studentId) || notComing.has(s.studentId))
  );
  const named = seated.map((s) => {
    const reason = notComing.get(s.studentId);
    return reason ? `${s.studentNameSnapshot} (${reason})` : s.studentNameSnapshot;
  });
  return {
    name: 'absent_seated',
    severity: 'blocker',
    passed: seated.length === 0,
    message:
      seated.length === 0
        ? 'Everyone seated should be on their trip'
        : `Seated but should not be: ${named.join(', ')}`,
  };
}

function checkMissingBirthDate(names: string[]): ReadinessCheck {
  return {
    name: 'missing_birth_date',
    severity: 'warning',
    passed: names.length === 0,
    message:
      names.length === 0
        ? 'Every seated child has a birth date'
        : `No birth date, so the booster may be wrong: ${names.join(', ')}`,
  };
}

function checkMissingDriver(routes: VehicleRoute[]): ReadinessCheck {
  const missing = routes.filter((r) => r.stops.length > 0 && !r.driverName);
  return {
    name: 'missing_driver',
    severity: 'blocker',
    passed: missing.length === 0,
    message:
      missing.length === 0
        ? 'All vehicles have drivers'
        : `${missing.length} vehicle(s) have stops but no driver assigned`,
  };
}

function checkAbsentDriver(routes: VehicleRoute[]): ReadinessCheck {
  const absent = routes.filter((r) => r.stops.length > 0 && r.absentDriver);
  return {
    name: 'absent_driver',
    severity: 'blocker',
    passed: absent.length === 0,
    message:
      absent.length === 0
        ? 'Every driver is working'
        : absent.map((r) => `${r.vehicleName}: ${r.absentDriver} isn't working`).join('; '),
  };
}

function checkAbsentStaff(routes: VehicleRoute[]): ReadinessCheck {
  const absent = routes.filter((r) => r.stops.length > 0 && r.absentStaff?.length);
  return {
    name: 'absent_staff',
    severity: 'warning',
    passed: absent.length === 0,
    message:
      absent.length === 0
        ? 'All other staff are working'
        : absent
            .map((r) => `${r.vehicleName}: ${r.absentStaff?.join(', ')} not working`)
            .join('; '),
  };
}

function checkOverCapacity(routes: VehicleRoute[]): ReadinessCheck {
  const over = routes.filter((r) => r.assignedCount > r.kidsSeats);
  return {
    name: 'over_capacity',
    severity: 'blocker',
    passed: over.length === 0,
    message:
      over.length === 0
        ? 'All vehicles within capacity'
        : over
            .map(
              (r) => `${r.vehicleName}: ${r.assignedCount} students but only ${r.kidsSeats} seats`
            )
            .join('; '),
  };
}

function checkBoosterShortage(routes: VehicleRoute[]): ReadinessCheck {
  const short = routes.filter((r) => r.boosterRequiredCount > r.boosterSeats);
  return {
    name: 'booster_shortage',
    severity: 'warning',
    passed: short.length === 0,
    message:
      short.length === 0
        ? 'Booster capacity sufficient'
        : short
            .map(
              (r) =>
                `${r.vehicleName}: ${r.boosterRequiredCount} boosters needed but ${r.boosterSeats} available`
            )
            .join('; '),
  };
}

function checkMissingAddress(routes: VehicleRoute[]): ReadinessCheck {
  const missing = routes.flatMap((r) => r.stops.filter((s) => !s.schoolAddressSnapshot));
  return {
    name: 'missing_address',
    severity: 'warning',
    passed: missing.length === 0,
    message:
      missing.length === 0
        ? 'All stops have school addresses'
        : `${missing.length} stop(s) missing school address`,
  };
}

function checkDuplicateStudent(routes: VehicleRoute[]): ReadinessCheck {
  const allStudentIds = routes.flatMap((r) => r.stops.map((s) => s.studentId));
  const seen = new Set<string>();
  const duplicates = new Set<string>();

  for (const id of allStudentIds) {
    if (seen.has(id)) {
      duplicates.add(id);
    }
    seen.add(id);
  }

  return {
    name: 'duplicate_student',
    severity: 'blocker',
    passed: duplicates.size === 0,
    message:
      duplicates.size === 0
        ? 'No duplicate students'
        : `${duplicates.size} student(s) assigned to multiple vehicles`,
  };
}

export function validateReadiness(input: ReadinessInput): ReadinessResult {
  const blocking = new Set(input.blockingWarnings ?? []);
  const checks: ReadinessCheck[] = [
    checkUnroutedStudents(input.routes, input.allRoutableStudentIds),
    checkAbsentSeated(input.routes, input.allRoutableStudentIds, input.notComing ?? new Map()),
    checkMissingDriver(input.routes),
    checkAbsentDriver(input.routes),
    checkAbsentStaff(input.routes),
    checkOverCapacity(input.routes),
    checkBoosterShortage(input.routes),
    checkMissingAddress(input.routes),
    checkMissingBirthDate(input.missingBirthDates ?? []),
    checkDuplicateStudent(input.routes),
  ].map((check) => (blocking.has(check.name) ? { ...check, severity: 'blocker' } : check));

  const blockerCount = checks.filter((c) => !c.passed && c.severity === 'blocker').length;
  const warningCount = checks.filter((c) => !c.passed && c.severity === 'warning').length;

  return {
    checks,
    canExport: blockerCount === 0,
    blockerCount,
    warningCount,
  };
}
