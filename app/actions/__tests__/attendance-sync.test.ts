// The mocks must load before the actions they replace.
// biome-ignore-start assist/source/organizeImports: see above.
import {
  attendanceRows,
  createClient,
  fakeSupabase,
  getAuthorizedUser,
  getSystemSettings,
} from './helpers/routeActionMocks';

// biome-ignore-end assist/source/organizeImports: see above.
import { revalidatePath } from 'next/cache';
import { saveManualOverrideAction } from '../attendance';

describe('attendance synchronization RPCs', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getSystemSettings).mockResolvedValue({
      defaultDismissalTime: '15:00',
      defaultEarlyDismissalTime: '14:00',
      timezone: 'America/Vancouver',
      routeOriginLat: null,
      routeOriginLng: null,
    });
  });

  it('persists all computed candidate rows in one synchronization RPC', async () => {
    const { materializeAttendanceForDate: actualMaterialize } = jest.requireActual<
      typeof import('@/lib/routes/materialize-attendance')
    >('@/lib/routes/materialize-attendance');
    const { client, calls } = fakeSupabase(
      {
        asp_students: {
          data: [
            {
              id: attendanceRows[1]?.studentId,
              name: 'Present Student',
              school_id: 'school-1',
              date_of_birth: null,
              drop_off_only: false,
              dismissal_time: null,
              early_dismissal_time: null,
              status: 'active',
            },
          ],
          error: null,
        },
        asp_enrollments: {
          data: [
            {
              id: 'enrollment-1',
              student_id: attendanceRows[1]?.studentId,
              start_date: '2026-01-01',
              end_date: null,
              contract_days: ['Mon'],
              status: 'active',
            },
          ],
          error: null,
        },
        asp_calendar_rules: { data: [], error: null },
        asp_schools: {
          data: [
            {
              id: 'school-1',
              name: 'School One',
              standard_dismissal_time: '15:00',
              early_dismissal_time: '14:00',
            },
          ],
          error: null,
        },
        asp_daily_attendance: { data: [], error: null },
        asp_settings: { data: [], error: null },
      },
      { data: [{ student_id: attendanceRows[1]?.studentId }], error: null }
    );

    const result = await actualMaterialize(client, '2026-07-06');

    expect(result).toHaveLength(1);
    const rpc = calls.find((call) => call.method === 'rpc');
    expect(rpc?.args[0]).toBe('persist_materialized_attendance_and_sync_plan');
    expect(rpc?.args[1]).toEqual({
      p_date: '2026-07-06',
      p_rows: [
        expect.objectContaining({
          student_id: attendanceRows[1]?.studentId,
          date: '2026-07-06',
          status: 'P',
          original_status: 'P',
          is_manual_override: false,
          modified_by: 'system',
        }),
      ],
    });
    expect(calls.filter((call) => call.method === 'rpc')).toHaveLength(1);
    expect(calls.some((call) => call.method === 'insert' || call.method === 'update')).toBe(false);
  });

  it('propagates source query and persistence RPC errors', async () => {
    const { materializeAttendanceForDate: actualMaterialize } = jest.requireActual<
      typeof import('@/lib/routes/materialize-attendance')
    >('@/lib/routes/materialize-attendance');
    const sourceError = new Error('students failed');
    const source = fakeSupabase({
      asp_students: { data: null, error: sourceError },
      asp_settings: { data: [], error: null },
    });
    await expect(actualMaterialize(source.client, '2026-07-06')).rejects.toBe(sourceError);

    const rpcError = new Error('sync failed');
    const rpc = fakeSupabase(
      { asp_settings: { data: [], error: null } },
      { data: null, error: rpcError }
    );
    await expect(actualMaterialize(rpc.client, '2026-07-06')).rejects.toBe(rpcError);
  });

  it('saves a staff override through the audited synchronization RPC', async () => {
    const { client, calls } = fakeSupabase({}, { data: { id: 'attendance-1' }, error: null });
    jest.mocked(createClient).mockResolvedValue(client as never);
    jest.mocked(getAuthorizedUser).mockResolvedValue({ id: 'staff-1', role: 'staff' });

    await expect(
      saveManualOverrideAction({
        student_id: attendanceRows[1]?.studentId,
        date: '2026-07-06',
        status: 'ED',
        effective_dismissal_time: '13:30',
      })
    ).resolves.toEqual({ data: { id: 'attendance-1' } });

    expect(getAuthorizedUser).toHaveBeenCalledWith(client);
    expect(calls).toContainEqual({
      method: 'rpc',
      args: [
        'save_attendance_override_and_sync_plan',
        {
          p_student_id: attendanceRows[1]?.studentId,
          p_date: '2026-07-06',
          p_status: 'ED',
          p_effective_dismissal_time: '13:30',
        },
      ],
    });
    for (const path of ['/attendance', '/route-management', '/route-history']) {
      expect(revalidatePath).toHaveBeenCalledWith(path);
    }
  });

  it('propagates an override synchronization error', async () => {
    const rpcError = new Error('override failed');
    const { client } = fakeSupabase({}, { data: null, error: rpcError });
    jest.mocked(createClient).mockResolvedValue(client as never);
    jest.mocked(getAuthorizedUser).mockResolvedValue({ id: 'owner-1', role: 'owner' });

    await expect(
      saveManualOverrideAction({
        student_id: attendanceRows[0]?.studentId,
        date: '2026-07-06',
        status: 'A',
      })
    ).rejects.toBe(rpcError);
  });
});
