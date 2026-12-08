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
}

export interface RouteGenerationResult {
  routes: VehicleRoute[];
  unroutedStudentIds: string[];
  warnings: string[];
}

export const READINESS_CHECK_NAMES = [
  'stale_route',
  'unrouted_students',
  'missing_driver',
  'missing_helper',
  'over_capacity',
  'booster_shortage',
  'missing_address',
  'duplicate_student',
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

export type RouteEditActionType = 'move' | 'reorder' | 'add' | 'remove';

export interface RouteEditAction {
  type: RouteEditActionType;
  stopId?: string;
  studentId?: string;
  sourceRouteId?: string;
  targetRouteId?: string;
  newSeatNumber?: number;
  newOrderIndex?: number;
}

export interface StaffScheduleEntry {
  staffId: string;
  staffName: string;
  capabilities: string[];
  dates: Array<{
    date: string;
    isAvailable: boolean;
    assignment: {
      vehicleId: string;
      vehicleName: string;
      role: 'driver' | 'helper';
    } | null;
  }>;
}
