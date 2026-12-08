// Import this first: it replaces the route actions' dependencies with mocks.
import type { Db } from '@/lib/supabase/db';

jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }));
jest.mock('@/lib/routes/materialize-attendance', () => ({
  changeAttendance: jest.fn(),
  materializeAttendanceForDate: jest.fn(),
}));
jest.mock('@/lib/routes/refresh-distances', () => ({
  refreshRouteDistances: jest.fn(),
}));
jest.mock('@/lib/security/authorization', () => ({
  getAuthorizedUser: jest.fn(),
  requireOwner: jest.fn(),
}));
jest.mock('@/lib/supabase/route-plans', () => ({
  finalizePlan: jest.fn(),
  getPlanById: jest.fn(),
  getPlanForDate: jest.fn(),
  replacePlanSnapshot: jest.fn(),
  syncPlan: jest.fn(),
}));
jest.mock('@/lib/supabase/route-plan-students', () => ({ getPlanStudents: jest.fn() }));
jest.mock('@/lib/supabase/route-stops', () => ({
  assignRouteSchoolGroup: jest.fn(),
  assignRouteStudent: jest.fn(),
  getStopById: jest.fn(),
  getStopsForPlan: jest.fn(),
  getStopsForRoute: jest.fn(),
  moveRouteStop: jest.fn(),
  removeRouteStop: jest.fn(),
  reorderRouteStops: jest.fn(),
  repositionRouteStopSeat: jest.fn(),
  setRouteStopResponsibleStaff: jest.fn(),
}));
jest.mock('@/lib/supabase/routes', () => ({
  createRouteLane: jest.fn(),
  deleteRouteLane: jest.fn(),
  getRoutesForPlan: jest.fn(),
  getRouteWithPlan: jest.fn(),
  setRouteVehicle: jest.fn(),
}));
jest.mock('@/lib/supabase/staff', () => ({ getStaffById: jest.fn() }));
jest.mock('@/lib/supabase/staff-schedule', () => ({
  getAssignmentsForDate: jest.fn(),
  getAvailabilityForDate: jest.fn(),
  removeAssignmentForVehicleDateRole: jest.fn(),
  upsertAssignmentForVehicleDate: jest.fn(),
}));
jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }));
jest.mock('@/lib/supabase/settings', () => ({ getSystemSettings: jest.fn() }));
jest.mock('@/lib/supabase/vehicles', () => ({
  getActiveVehicles: jest.fn(),
  getVehicleById: jest.fn(),
}));

export const { changeAttendance, materializeAttendanceForDate } = jest.requireMock(
  '@/lib/routes/materialize-attendance'
) as { changeAttendance: jest.Mock; materializeAttendanceForDate: jest.Mock };
export const { refreshRouteDistances } = jest.requireMock('@/lib/routes/refresh-distances') as {
  refreshRouteDistances: jest.Mock;
};
export const { getAuthorizedUser, requireOwner } = jest.requireMock(
  '@/lib/security/authorization'
) as { getAuthorizedUser: jest.Mock; requireOwner: jest.Mock };
export const { getPlanById, getPlanForDate, replacePlanSnapshot } = jest.requireMock(
  '@/lib/supabase/route-plans'
) as {
  finalizePlan: jest.Mock;
  getPlanById: jest.Mock;
  getPlanForDate: jest.Mock;
  replacePlanSnapshot: jest.Mock;
};
export const { getPlanStudents } = jest.requireMock('@/lib/supabase/route-plan-students') as {
  getPlanStudents: jest.Mock;
};
export const {
  assignRouteSchoolGroup,
  assignRouteStudent,
  getStopById,
  getStopsForPlan,
  getStopsForRoute,
  moveRouteStop,
  removeRouteStop,
  reorderRouteStops: reorderRouteStopsRpc,
  repositionRouteStopSeat: repositionRouteStopSeatRpc,
  setRouteStopResponsibleStaff,
} = jest.requireMock('@/lib/supabase/route-stops') as Record<
  | 'assignRouteSchoolGroup'
  | 'assignRouteStudent'
  | 'getStopById'
  | 'getStopsForPlan'
  | 'getStopsForRoute'
  | 'moveRouteStop'
  | 'removeRouteStop'
  | 'reorderRouteStops'
  | 'repositionRouteStopSeat'
  | 'setRouteStopResponsibleStaff',
  jest.Mock
>;
export const {
  createRouteLane,
  deleteRouteLane,
  getRoutesForPlan,
  getRouteWithPlan,
  setRouteVehicle: setRouteVehicleRpc,
} = jest.requireMock('@/lib/supabase/routes') as {
  createRouteLane: jest.Mock;
  deleteRouteLane: jest.Mock;
  getRoutesForPlan: jest.Mock;
  getRouteWithPlan: jest.Mock;
  setRouteVehicle: jest.Mock;
};
export const { getStaffById } = jest.requireMock('@/lib/supabase/staff') as {
  getStaffById: jest.Mock;
};
export const {
  getAvailabilityForDate,
  removeAssignmentForVehicleDateRole,
  upsertAssignmentForVehicleDate,
} = jest.requireMock('@/lib/supabase/staff-schedule') as Record<
  | 'getAvailabilityForDate'
  | 'removeAssignmentForVehicleDateRole'
  | 'upsertAssignmentForVehicleDate',
  jest.Mock
>;
export const { createClient } = jest.requireMock('@/lib/supabase/server') as {
  createClient: jest.Mock;
};
export const { getSystemSettings } = jest.requireMock('@/lib/supabase/settings') as {
  getSystemSettings: jest.Mock;
};
export const { getActiveVehicles, getVehicleById } = jest.requireMock(
  '@/lib/supabase/vehicles'
) as {
  getActiveVehicles: jest.Mock;
  getVehicleById: jest.Mock;
};

type DbResponse = { data: unknown; error: Error | null };
type DbCall = { method: string; args: unknown[] };

export function fakeSupabase(
  tables: Record<string, DbResponse> = {},
  rpcResponse: DbResponse = { data: null, error: null }
) {
  const calls: DbCall[] = [];
  const client = {
    from(table: string) {
      calls.push({ method: 'from', args: [table] });
      const chain = new Proxy(
        {},
        {
          get: (_target, method: string) => {
            if (method === 'then') {
              return (resolve: (response: DbResponse) => void) =>
                resolve(tables[table] ?? { data: [], error: null });
            }
            return (...args: unknown[]) => {
              calls.push({ method, args });
              return chain;
            };
          },
        }
      );
      return chain;
    },
    rpc(name: string, args: unknown) {
      calls.push({ method: 'rpc', args: [name, args] });
      return Promise.resolve(rpcResponse);
    },
  } as unknown as Db;
  return { client, calls };
}

export const attendanceRows = [
  {
    studentId: '11111111-1111-4111-8111-111111111111',
    status: 'A' as const,
    dismissalTime: null,
    needsBooster: false,
    appliedRules: [],
    reason: null,
    warnings: [],
    isManualOverride: false,
    manualTime: null,
  },
  {
    studentId: '22222222-2222-4222-8222-222222222222',
    status: 'P' as const,
    dismissalTime: '15:00',
    needsBooster: true,
    appliedRules: ['rule-1'],
    reason: null,
    warnings: [],
    isManualOverride: false,
  },
];
