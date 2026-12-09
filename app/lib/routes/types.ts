export type RouteStatus = 'draft' | 'active' | 'completed' | 'stale';

export interface RouteStop {
  id: string;
  routeId: string;
  studentId: string;
  schoolId: string;
  seatNumber: number;
  orderIndex: number;
  distanceFromPrevKm: number | null;
  durationFromPrevMin: number | null;
  needsBooster: boolean;
  studentNameSnapshot: string;
  schoolNameSnapshot: string;
  schoolAddressSnapshot: string | null;
  dismissalTimeSnapshot: string | null;
  responsibleStaffId?: string | null;
  stopOrder?: string | null;
  responsibleStaffNameSnapshot?: string | null;
}

export interface VehicleRoute {
  id: string;
  date: string;
  vehicleId: string;
  vehicleName: string;
  status: RouteStatus;
  totalDistanceKm: number | null;
  driverName: string | null;
  helperName: string | null;
  stops: RouteStop[];
  kidsSeats: number;
  boosterSeats: number;
  assignedCount: number;
  boosterRequiredCount: number;
  /** The driver, if they aren't working that day. */
  absentDriver?: string | null;
  /** A helper or responsible person who isn't working that day. */
  absentStaff?: string[];
}

export const READINESS_CHECK_NAMES = [
  'unrouted_students',
  'missing_driver',
  'absent_driver',
  'missing_helper',
  'absent_staff',
  'over_capacity',
  'booster_shortage',
  'missing_address',
  'duplicate_student',
  'absent_seated',
  'missing_birth_date',
] as const;

export type ReadinessCheckName = (typeof READINESS_CHECK_NAMES)[number];
export type ReadinessSeverity = 'blocker' | 'warning';

export interface ReadinessCheck {
  name: ReadinessCheckName;
  severity: ReadinessSeverity;
  passed: boolean;
  message: string;
}

export interface ReadinessResult {
  checks: ReadinessCheck[];
  canExport: boolean;
  blockerCount: number;
  warningCount: number;
}
