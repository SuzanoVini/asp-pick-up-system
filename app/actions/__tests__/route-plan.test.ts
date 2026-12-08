// The mocks must load before the actions they replace.
// biome-ignore-start assist/source/organizeImports: see above.
import {
  attendanceRows,
  createClient,
  createRouteLane,
  fakeSupabase,
  getActiveVehicles,
  getAuthorizedUser,
  getPlanForDate,
  getRoutesForPlan,
  materializeAttendanceForDate,
  replacePlanSnapshot,
  requireOwner,
  setRouteVehicleRpc,
} from './helpers/routeActionMocks';

// biome-ignore-end assist/source/organizeImports: see above.
import { revalidatePath } from 'next/cache';
import { createOrRefreshRoutePlan } from '../route-management';

describe('createOrRefreshRoutePlan', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAuthorizedUser).mockResolvedValue({ id: 'owner-1', role: 'owner' });
    jest.mocked(materializeAttendanceForDate).mockResolvedValue(attendanceRows);
  });

  it('keeps same-weekday dates isolated and never replaces plans that have route lanes', async () => {
    const { client } = fakeSupabase();
    jest.mocked(createClient).mockResolvedValue(client as never);
    jest
      .mocked(getPlanForDate)
      .mockResolvedValueOnce({ id: 'plan-1', plan_date: '2026-07-06', status: 'draft' })
      .mockResolvedValueOnce({ id: 'plan-2', plan_date: '2026-07-13', status: 'finalized' });
    jest.mocked(getRoutesForPlan).mockResolvedValue([{ id: 'route-1' }] as never);

    await expect(createOrRefreshRoutePlan({ date: '2026-07-06' })).resolves.toMatchObject({
      id: 'plan-1',
    });
    await expect(createOrRefreshRoutePlan({ date: '2026-07-13' })).resolves.toMatchObject({
      id: 'plan-2',
    });

    expect(getPlanForDate).toHaveBeenNthCalledWith(1, client, '2026-07-06');
    expect(getPlanForDate).toHaveBeenNthCalledWith(2, client, '2026-07-13');
    expect(materializeAttendanceForDate).toHaveBeenNthCalledWith(1, client, '2026-07-06');
    expect(materializeAttendanceForDate).toHaveBeenNthCalledWith(2, client, '2026-07-13');
    expect(replacePlanSnapshot).not.toHaveBeenCalled();
  });

  it('atomically replaces an empty plan snapshot with every attendance status', async () => {
    const { client } = fakeSupabase({
      asp_students: {
        data: [
          {
            id: attendanceRows[0]?.studentId,
            name: 'Absent Student',
            school_id: null,
            drop_off_only: false,
          },
          {
            id: attendanceRows[1]?.studentId,
            name: 'Present Student',
            school_id: 'school-1',
            drop_off_only: true,
          },
        ],
        error: null,
      },
      asp_schools: { data: [{ id: 'school-1', name: 'School One' }], error: null },
    });
    jest.mocked(createClient).mockResolvedValue(client as never);
    jest.mocked(getPlanForDate).mockResolvedValue({
      id: 'plan-1',
      plan_date: '2026-07-06',
      status: 'draft',
    });
    jest.mocked(getRoutesForPlan).mockResolvedValue([]);
    jest.mocked(replacePlanSnapshot).mockResolvedValue({ id: 'plan-1', status: 'draft' });
    jest.mocked(getActiveVehicles).mockResolvedValue([]);

    await createOrRefreshRoutePlan({ date: '2026-07-06' });

    expect(getAuthorizedUser).toHaveBeenCalledWith(client);
    expect(requireOwner).toHaveBeenCalledWith({ id: 'owner-1', role: 'owner' });
    expect(replacePlanSnapshot).toHaveBeenCalledWith(client, '2026-07-06', [
      {
        student_id: attendanceRows[0]?.studentId,
        school_id: null,
        attendance_status: 'A',
        drop_off_only: false,
        needs_booster: false,
        student_name_snapshot: 'Absent Student',
        school_name_snapshot: 'Unassigned school',
      },
      {
        student_id: attendanceRows[1]?.studentId,
        school_id: 'school-1',
        attendance_status: 'P',
        drop_off_only: true,
        needs_booster: true,
        student_name_snapshot: 'Present Student',
        school_name_snapshot: 'School One',
      },
    ]);
    expect(revalidatePath).toHaveBeenCalledWith('/route-management');
    expect(revalidatePath).toHaveBeenCalledWith('/route-management?date=2026-07-06');
  });

  it('does not structurally replace a finalized plan without route lanes', async () => {
    const { client } = fakeSupabase();
    const finalized = { id: 'plan-1', plan_date: '2026-07-06', status: 'finalized' };
    jest.mocked(createClient).mockResolvedValue(client as never);
    jest.mocked(getPlanForDate).mockResolvedValue(finalized);
    jest.mocked(getRoutesForPlan).mockResolvedValue([]);

    await expect(createOrRefreshRoutePlan({ date: '2026-07-06' })).resolves.toBe(finalized);
    expect(replacePlanSnapshot).not.toHaveBeenCalled();
  });

  it('rejects before synchronization when the caller is not an owner', async () => {
    const { client } = fakeSupabase();
    jest.mocked(createClient).mockResolvedValue(client as never);
    jest.mocked(getAuthorizedUser).mockResolvedValue({ id: 'staff-1', role: 'staff' });
    jest.mocked(requireOwner).mockImplementationOnce(() => {
      throw new Error('Owner access required');
    });

    await expect(createOrRefreshRoutePlan({ date: '2026-07-06' })).rejects.toThrow(
      'Owner access required'
    );
    expect(materializeAttendanceForDate).not.toHaveBeenCalled();
    expect(getPlanForDate).not.toHaveBeenCalled();
    expect(replacePlanSnapshot).not.toHaveBeenCalled();
  });

  it('rejects a non-null school reference when its metadata is missing', async () => {
    const { client } = fakeSupabase({
      asp_students: {
        data: [
          {
            id: attendanceRows[0]?.studentId,
            name: 'Absent Student',
            school_id: null,
            drop_off_only: false,
          },
          {
            id: attendanceRows[1]?.studentId,
            name: 'Present Student',
            school_id: 'missing-school',
            drop_off_only: false,
          },
        ],
        error: null,
      },
      asp_schools: { data: [], error: null },
    });
    jest.mocked(createClient).mockResolvedValue(client as never);
    jest.mocked(getPlanForDate).mockResolvedValue({
      id: 'plan-1',
      plan_date: '2026-07-06',
      status: 'draft',
    });
    jest.mocked(getRoutesForPlan).mockResolvedValue([]);

    await expect(createOrRefreshRoutePlan({ date: '2026-07-06' })).rejects.toThrow(
      'Missing school metadata for missing-school'
    );
    expect(replacePlanSnapshot).not.toHaveBeenCalled();
  });

  it('creates one lane per active vehicle when the plan has no lanes yet', async () => {
    const { client } = fakeSupabase();
    jest.mocked(createClient).mockResolvedValue(client as never);
    jest.mocked(materializeAttendanceForDate).mockResolvedValue([]);
    jest.mocked(getPlanForDate).mockResolvedValue({
      id: 'plan-1',
      plan_date: '2026-07-06',
      status: 'draft',
    });
    jest.mocked(getRoutesForPlan).mockResolvedValue([]);
    jest.mocked(replacePlanSnapshot).mockResolvedValue({
      id: 'plan-1',
      plan_date: '2026-07-06',
      status: 'draft',
    });
    jest.mocked(getActiveVehicles).mockResolvedValue([
      { id: 'vehicle-1', name: 'Van One', is_active: true },
      { id: 'vehicle-2', name: 'Van Two', is_active: true },
    ]);
    jest
      .mocked(createRouteLane)
      .mockResolvedValueOnce({ id: 'route-1' })
      .mockResolvedValueOnce({ id: 'route-2' });

    await createOrRefreshRoutePlan({ date: '2026-07-06' });

    expect(createRouteLane).toHaveBeenCalledTimes(2);
    expect(setRouteVehicleRpc).toHaveBeenCalledWith(client, 'route-1', 'vehicle-1');
    expect(setRouteVehicleRpc).toHaveBeenCalledWith(client, 'route-2', 'vehicle-2');
  });

  it('does not create lanes again when the plan already has lanes', async () => {
    const { client } = fakeSupabase();
    jest.mocked(createClient).mockResolvedValue(client as never);
    jest.mocked(getPlanForDate).mockResolvedValue({
      id: 'plan-1',
      plan_date: '2026-07-06',
      status: 'draft',
    });
    jest.mocked(getRoutesForPlan).mockResolvedValue([{ id: 'route-1' }]);
    jest
      .mocked(getActiveVehicles)
      .mockResolvedValue([{ id: 'vehicle-1', name: 'Van One', is_active: true }]);

    await createOrRefreshRoutePlan({ date: '2026-07-06' });

    expect(createRouteLane).not.toHaveBeenCalled();
  });
});
