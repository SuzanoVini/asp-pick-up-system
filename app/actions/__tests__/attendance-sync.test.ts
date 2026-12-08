// The mocks must load before the actions they replace.
// biome-ignore-start assist/source/organizeImports: see above.
import {
  attendanceRows,
  createClient,
  fakeSupabase,
  getSystemSettings,
  materializeAttendanceForDate,
  requireOwner,
} from './helpers/routeActionMocks';

// biome-ignore-end assist/source/organizeImports: see above.
import { clearManualOverrideAction, saveManualOverrideAction } from '../attendance';

const { materializeAttendanceForDate: materialize } = jest.requireActual<
  typeof import('@/lib/routes/materialize-attendance')
>('@/lib/routes/materialize-attendance');

const studentId = attendanceRows[1]?.studentId;
const monday = '2099-01-05';

const tables = {
  asp_students: {
    data: [
      {
        id: studentId,
        name: 'Student Alpha',
        school_id: 'school-1',
        date_of_birth: '2089-06-01',
        dismissal_time: null,
        early_dismissal_time: null,
        first_pickup_date: null,
        status: 'active',
      },
    ],
    error: null,
  },
  asp_enrollments: {
    data: [
      {
        id: 'enrollment-1',
        student_id: studentId,
        start_date: '2026-01-01',
        end_date: null,
        contract_days: ['Mon'],
        drop_off_days: [],
        status: 'active',
      },
    ],
    error: null,
  },
  asp_schools: {
    data: [
      {
        id: 'school-1',
        name: 'School One',
        standard_dismissal_time: null,
        early_dismissal_time: null,
        weekday_dismissal_times: {},
      },
    ],
    error: null,
  },
};

function useSettings(settings: Record<string, unknown> = {}) {
  jest.mocked(getSystemSettings).mockResolvedValue({
    defaultDismissalTime: '15:00',
    defaultEarlyDismissalTime: '14:00',
    boosterAge: 9,
    specialTimeWins: 'school',
    timezone: 'America/Vancouver',
    ...settings,
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  useSettings();
});

describe('saving a calculated day', () => {
  async function savedRows() {
    const { client, calls } = fakeSupabase(tables);
    await materialize(client, monday);
    return calls.filter((call) => call.method === 'rpc').map((call) => call.args);
  }

  it('saves every child in one call', async () => {
    expect(await savedRows()).toEqual([
      [
        'asp_save_attendance',
        {
          p_date: monday,
          p_rows: [
            {
              student_id: studentId,
              status: 'P',
              dismissal_time: '15:00',
              needs_booster: false,
              applied_rule_ids: [],
            },
          ],
        },
      ],
    ]);
  });

  it('follows the dismissal time and booster age settings', async () => {
    useSettings({ defaultDismissalTime: '15:10', boosterAge: 12 });
    const rows = await savedRows();
    expect(rows).toMatchObject([
      ['asp_save_attendance', { p_rows: [{ dismissal_time: '15:10', needs_booster: true }] }],
    ]);
  });

  it('calculates a past day without saving it', async () => {
    const { client, calls } = fakeSupabase(tables);
    const results = await materialize(client, '2026-07-06');
    expect(results).toHaveLength(1);
    expect(calls.some((call) => call.method === 'rpc')).toBe(false);
  });

  it('reports a failed query or save', async () => {
    const error = new Error('failed');
    const source = fakeSupabase({ asp_students: { data: null, error } });
    await expect(materialize(source.client, monday)).rejects.toBe(error);
    const save = fakeSupabase(tables, { data: null, error });
    await expect(materialize(save.client, monday)).rejects.toBe(error);
  });
});

describe('changing a status by hand', () => {
  function useClient(error: Error | null = null) {
    const fake = fakeSupabase({}, { data: null, error });
    jest.mocked(createClient).mockResolvedValue(fake.client as never);
    return fake;
  }
  const form = { student_id: studentId, date: monday, status: 'ED' };

  it('saves it, then recalculates the day', async () => {
    const { client, calls } = useClient();
    const result = await saveManualOverrideAction({ ...form, effective_dismissal_time: '13:30' });

    expect(result).toEqual({});
    expect(calls).toContainEqual({
      method: 'rpc',
      args: [
        'save_attendance_override_and_sync_plan',
        {
          p_student_id: studentId,
          p_date: monday,
          p_status: 'ED',
          p_effective_dismissal_time: '13:30',
        },
      ],
    });
    expect(materializeAttendanceForDate).toHaveBeenCalledWith(client, monday);
  });

  it('goes back to automatic, then recalculates the day', async () => {
    const { client, calls } = useClient();
    expect(await clearManualOverrideAction({ student_id: studentId, date: monday })).toEqual({});
    expect(calls).toContainEqual({
      method: 'rpc',
      args: ['asp_clear_attendance_override', { p_student_id: studentId, p_date: monday }],
    });
    expect(materializeAttendanceForDate).toHaveBeenCalledWith(client, monday);
  });

  it.each(['X', '', null])('rejects the status %p', async (status) => {
    const { calls } = useClient();
    const result = await saveManualOverrideAction({ ...form, status });
    expect(result.error).toBeTruthy();
    expect(calls).toEqual([]);
  });

  it('is for owners only', async () => {
    const { calls } = useClient();
    jest.mocked(requireOwner).mockImplementationOnce(() => {
      throw new Error('Owner access required');
    });
    await expect(saveManualOverrideAction(form)).rejects.toThrow('Owner access required');
    expect(calls).toEqual([]);
  });

  it('reports a failed save', async () => {
    const error = new Error('failed');
    useClient(error);
    await expect(saveManualOverrideAction(form)).rejects.toBe(error);
    expect(materializeAttendanceForDate).not.toHaveBeenCalled();
  });
});
