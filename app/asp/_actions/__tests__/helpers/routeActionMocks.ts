// Import this first: it replaces the route actions' dependencies with mocks.
import type { Db } from '@/asp/_lib/supabase/db';

jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }));
jest.mock('@/asp/_lib/routes/materialize-attendance', () => ({
  AttendanceRuleError: class AttendanceRuleError extends Error {},
  changeAttendance: jest.fn(),
  materializeAttendanceForDate: jest.fn(),
}));
jest.mock('@/asp/_lib/security/authorization', () => ({
  getAuthorizedUser: jest.fn(),
  requireOwner: jest.fn(),
}));
jest.mock('@/asp/_lib/supabase/server', () => ({ createClient: jest.fn() }));
jest.mock('@/asp/_lib/supabase/settings', () => ({ getSystemSettings: jest.fn() }));
export const { changeAttendance, materializeAttendanceForDate } = jest.requireMock(
  '@/asp/_lib/routes/materialize-attendance'
) as { changeAttendance: jest.Mock; materializeAttendanceForDate: jest.Mock };
export const { getAuthorizedUser, requireOwner } = jest.requireMock(
  '@/asp/_lib/security/authorization'
) as { getAuthorizedUser: jest.Mock; requireOwner: jest.Mock };
export const { createClient } = jest.requireMock('@/asp/_lib/supabase/server') as {
  createClient: jest.Mock;
};
export const { getSystemSettings } = jest.requireMock('@/asp/_lib/supabase/settings') as {
  getSystemSettings: jest.Mock;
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
