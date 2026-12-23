// The mocks must load before the actions they replace.
// biome-ignore-start assist/source/organizeImports: see above.
import {
  attendanceRows,
  changeAttendance,
  createClient,
  fakeSupabase,
  getSystemSettings,
  requireOwner,
} from './helpers/routeActionMocks';

// biome-ignore-end assist/source/organizeImports: see above.
import { clearManualOverrideAction, saveManualOverrideAction } from '../attendance';

const { materializeAttendanceForDate: materialize, changeAttendance: change } = jest.requireActual<
  typeof import('@/asp/_lib/routes/materialize-attendance')
>('@/asp/_lib/routes/materialize-attendance');

const studentId = attendanceRows[1]?.studentId;
const monday = '2099-01-05';

const tables = {
  asp_school_years: {
    data: [{ id: 'year-1', starts_on: '2026-01-01', ends_on: '2099-12-31' }],
    error: null,
  },
  asp_students: {
    data: [
      {
        id: studentId,
        name: 'Student Alpha',
        school_id: 'school-1',
        date_of_birth: '2089-06-01',
      },
    ],
    error: null,
  },
  asp_enrollments: {
    data: [
      {
        id: 'enrollment-1',
        student_id: studentId,
        school_year_id: 'year-1',
        school_id: 'school-1',
        dismissal_time: null,
        early_dismissal_time: null,
        first_pickup_date: null,
        start_date: '2026-01-01',
        end_date: '2099-12-31',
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
              is_manual: false,
              manual_status: null,
              manual_time: null,
              is_outside_program: false,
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

describe('changing one child', () => {
  const manual = { status: 'ED', dismissalTime: null } as const;

  async function changedWith(args: Parameters<typeof change>[1]) {
    const { client, calls } = fakeSupabase({
      ...tables,
      asp_daily_attendance: {
        data: [{ student_id: studentId, status: 'A', effective_dismissal_time: null }],
        error: null,
      },
    });
    await change(client, args);
    return calls.filter((call) => call.method === 'rpc').map((call) => call.args);
  }

  it('saves the change and the recalculated day in one call', async () => {
    const calls = await changedWith({ date: monday, studentId: studentId ?? '', manual });
    expect(calls).toEqual([
      [
        'asp_change_attendance',
        {
          p_student_id: studentId,
          p_date: monday,
          p_status: 'ED',
          p_dismissal_time: null,
          p_rows: [expect.objectContaining({ status: 'ED', dismissal_time: '14:00' })],
        },
      ],
    ]);
  });

  it('goes back to the calculated status and time', async () => {
    const calls = await changedWith({ date: monday, studentId: studentId ?? '', manual: null });
    expect(calls).toMatchObject([
      [
        'asp_change_attendance',
        { p_status: null, p_rows: [{ status: 'P', dismissal_time: '15:00' }] },
      ],
    ]);
  });
});

describe('attendance actions', () => {
  const form = { student_id: studentId, date: monday, status: 'ED' };

  beforeEach(() => {
    jest.mocked(createClient).mockResolvedValue(fakeSupabase().client as never);
  });

  it('saves a status and time', async () => {
    const result = await saveManualOverrideAction({ ...form, effective_dismissal_time: '13:30' });
    expect(result).toEqual({});
    expect(changeAttendance).toHaveBeenCalledWith(expect.anything(), {
      date: monday,
      studentId,
      manual: { status: 'ED', dismissalTime: '13:30' },
    });
  });

  it('goes back to automatic', async () => {
    expect(await clearManualOverrideAction({ student_id: studentId, date: monday })).toEqual({});
    expect(changeAttendance).toHaveBeenCalledWith(expect.anything(), {
      date: monday,
      studentId,
      manual: null,
    });
  });

  it.each(['X', '', null])('rejects the status %p', async (status) => {
    const result = await saveManualOverrideAction({ ...form, status });
    expect(result.error).toBeTruthy();
    expect(changeAttendance).not.toHaveBeenCalled();
  });

  it('is for owners only', async () => {
    jest.mocked(requireOwner).mockImplementation(() => {
      throw new Error('Owner access required');
    });
    await expect(saveManualOverrideAction(form)).rejects.toThrow('Owner access required');
    await expect(clearManualOverrideAction(form)).rejects.toThrow('Owner access required');
    expect(changeAttendance).not.toHaveBeenCalled();
    jest.mocked(requireOwner).mockReset();
  });

  it('reports a failed save', async () => {
    const error = new Error('failed');
    jest.mocked(changeAttendance).mockRejectedValueOnce(error);
    await expect(saveManualOverrideAction(form)).rejects.toBe(error);
  });

  it('tells the owner when the day does not allow that status', async () => {
    const { AttendanceRuleError } = jest.requireMock<{ AttendanceRuleError: typeof Error }>(
      '@/asp/_lib/routes/materialize-attendance'
    );
    jest.mocked(changeAttendance).mockRejectedValueOnce(new AttendanceRuleError('Not that day.'));
    await expect(saveManualOverrideAction(form)).resolves.toEqual({ error: 'Not that day.' });
  });
});
