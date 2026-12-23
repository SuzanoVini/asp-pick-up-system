import type { Db } from '@/asp/_lib/supabase/db';
import { openPlan, recalculatePlans } from '../open-plan';

jest.mock('@/asp/_lib/utils/dates', () => ({
  ...jest.requireActual<object>('@/asp/_lib/utils/dates'),
  todayInTimeZone: jest.fn(),
}));
jest.mock('@/asp/_lib/services/attendance/loadAttendanceDay', () => ({
  loadAttendanceDay: jest.fn(),
}));
jest.mock('@/asp/_lib/supabase/settings', () => ({
  getSystemSettings: () => Promise.resolve({ timezone: '' }),
}));
jest.mock('@/asp/_lib/supabase/route-plans', () => ({
  createPlan: jest.fn(),
  getPlanForDate: jest.fn(),
  getPlanById: jest.fn(),
  getDraftPlanDates: jest.fn(),
}));
jest.mock('@/asp/_lib/supabase/school-years', () => ({
  getSchoolYears: () => Promise.resolve([{ starts_on: '2026-09-08', ends_on: '2027-06-30' }]),
}));
jest.mock('next/server', () => ({ after: jest.fn() }));
jest.mock('../materialize-attendance', () => ({
  materializeAttendanceForDate: jest.fn(),
  toRows: () => [],
}));

const { todayInTimeZone } = jest.requireMock<{ todayInTimeZone: jest.Mock }>(
  '@/asp/_lib/utils/dates'
);
const { loadAttendanceDay } = jest.requireMock<{ loadAttendanceDay: jest.Mock }>(
  '@/asp/_lib/services/attendance/loadAttendanceDay'
);
const {
  createPlan: mockCreate,
  getPlanForDate: mockPlans,
  getPlanById: mockById,
  getDraftPlanDates: mockDates,
} = jest.requireMock<
  Record<'createPlan' | 'getPlanForDate' | 'getPlanById' | 'getDraftPlanDates', jest.Mock>
>('@/asp/_lib/supabase/route-plans');
const { materializeAttendanceForDate: mockMaterialize } = jest.requireMock<{
  materializeAttendanceForDate: jest.Mock;
}>('../materialize-attendance');

const MONDAY = '2026-10-05';
const TUESDAY = '2026-10-06';
const supabase = {} as Db;

function setUp(today: string, newDayStartsWith = 'last_week') {
  todayInTimeZone.mockReturnValue(today);
  loadAttendanceDay.mockResolvedValue({ results: [], settings: { newDayStartsWith } });
}

beforeEach(() => {
  jest.resetAllMocks();
  setUp(MONDAY);
  mockPlans.mockResolvedValue(null);
});

describe('openPlan', () => {
  it('starts nothing between two school years', async () => {
    setUp('2027-07-05');
    expect(await openPlan(supabase, '2027-07-05', { start: true })).toBeNull();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('brings a draft up to date after the page is sent when asked to', async () => {
    const { after } = jest.requireMock<{ after: jest.Mock }>('next/server');
    mockPlans.mockResolvedValue({ id: 'plan-1', status: 'draft' });
    mockMaterialize.mockResolvedValue([]);
    await openPlan(supabase, MONDAY, { syncLater: true });
    expect(mockMaterialize).not.toHaveBeenCalled();
    const [[later]] = after.mock.calls as [[() => Promise<void>]];
    await later();
    expect(mockMaterialize).toHaveBeenCalledWith(supabase, MONDAY);
  });

  it("starts today's plan from last week's, and returns it fetched by id", async () => {
    mockCreate.mockResolvedValue('plan-1');
    mockById.mockResolvedValue({ id: 'plan-1' });
    await expect(openPlan(supabase, MONDAY)).resolves.toEqual({ id: 'plan-1' });
    expect(mockCreate).toHaveBeenCalledWith(supabase, MONDAY, [], true);
    expect(mockById).toHaveBeenCalledWith(supabase, 'plan-1');
    expect(mockPlans).toHaveBeenCalledTimes(1);
  });

  it('starts empty when that is the setting', async () => {
    setUp(MONDAY, 'empty');
    await openPlan(supabase, MONDAY);
    expect(mockCreate).toHaveBeenCalledWith(supabase, MONDAY, [], false);
  });

  it('starts a later day only on request', async () => {
    await openPlan(supabase, TUESDAY);
    expect(mockCreate).not.toHaveBeenCalled();
    await openPlan(supabase, TUESDAY, { start: true });
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it('never starts a weekend', async () => {
    setUp('2026-10-04');
    await openPlan(supabase, '2026-10-04', { start: true });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('recalculates a plan that exists', async () => {
    mockPlans.mockResolvedValue({ status: 'draft' });
    await openPlan(supabase, TUESDAY);
    expect(mockMaterialize).toHaveBeenCalledWith(supabase, TUESDAY);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('leaves a past day alone', async () => {
    setUp(TUESDAY);
    mockPlans.mockResolvedValue({ status: 'draft' });
    await openPlan(supabase, MONDAY, { start: true });
    expect(mockMaterialize).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });
});

describe('recalculatePlans', () => {
  it('recalculates every plan from today', async () => {
    mockDates.mockResolvedValue([MONDAY, TUESDAY]);
    await recalculatePlans(supabase);
    expect(mockDates).toHaveBeenCalledWith(supabase, MONDAY);
    expect(mockMaterialize.mock.calls).toEqual([
      [supabase, MONDAY],
      [supabase, TUESDAY],
    ]);
  });

  it('does not fail the change that caused it', async () => {
    mockDates.mockRejectedValue(new Error('offline'));
    await expect(recalculatePlans(supabase)).resolves.toBeUndefined();
  });
});
