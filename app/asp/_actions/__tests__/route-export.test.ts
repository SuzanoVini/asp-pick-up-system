import { exportTrips } from '../route-export';

jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }));
jest.mock('@/asp/_lib/security/authorization', () => ({
  getAuthorizedUser: jest.fn(),
  requireOwner: jest.fn(),
}));
jest.mock('@/asp/_lib/supabase/server', () => ({ createClient: jest.fn() }));
jest.mock('@/asp/_lib/supabase/route-plans', () => ({
  getPlanById: () => Promise.resolve({ id: 'plan-1', plan_date: '2026-12-07' }),
}));
jest.mock('@/asp/_lib/routes/open-plan', () => ({ openPlan: jest.fn() }));
jest.mock('@/asp/_lib/settings/load', () => ({ loadSettings: jest.fn() }));
jest.mock('@/asp/_lib/routes/load-board', () => ({ loadBoard: jest.fn() }));
jest.mock('@/asp/_lib/routes/route-document', () => ({
  buildRouteDocument: () => ({ version: 0 }),
  buildFileName: () => 'Route.pdf',
  fingerprint: () => 'print',
}));
jest.mock('@/asp/_lib/supabase/route-exports', () => ({ saveExport: jest.fn() }));
jest.mock('@/asp/_lib/services/pdf/route-pdf', () => ({
  renderRoutePdf: () => Promise.resolve(Buffer.from('%PDF-')),
}));

const { openPlan } = jest.requireMock<{ openPlan: jest.Mock }>('@/asp/_lib/routes/open-plan');
const { loadSettings } = jest.requireMock<{ loadSettings: jest.Mock }>('@/asp/_lib/settings/load');
const { loadBoard } = jest.requireMock<{ loadBoard: jest.Mock }>('@/asp/_lib/routes/load-board');
const { saveExport } = jest.requireMock<{
  saveExport: jest.Mock<Promise<object>, [unknown, string, { reason: string | null }]>;
}>('@/asp/_lib/supabase/route-exports');

const unseated = {
  name: 'unrouted_students',
  severity: 'blocker',
  passed: false,
  message: '1 not seated',
};
const trip = (id: string, children: number) => ({
  id,
  stops: Array(children).fill({}),
  vehicleName: 'Van One',
  driverName: 'Driver Alpha One',
});

function board(checks: object[], trips = [trip('route-1', 2), trip('route-2', 0)]) {
  loadBoard.mockResolvedValue({ view: { readiness: { checks }, trips } });
}

const request = { planId: '10000000-0000-4000-8000-000000000001', routeIds: null };

describe('exportTrips', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    loadSettings.mockResolvedValue({ exportFileName: '' });
    saveExport.mockResolvedValue({ filename: 'Route.pdf', document: {} });
  });

  it('recalculates the day, then exports each trip with children', async () => {
    board([]);
    const result = await exportTrips({ ...request, overrideReason: null });
    expect(openPlan).toHaveBeenCalledWith(undefined, '2026-12-07');
    expect(saveExport).toHaveBeenCalledTimes(1);
    expect(saveExport.mock.calls[0]?.[2]).toMatchObject({ reason: null });
    expect(result.files).toEqual([
      { filename: 'Route.pdf', base64: 'JVBERi0=', caption: 'Van One: @Driver' },
    ]);
  });

  it('stops on a failed check, and goes ahead with a reason it saves', async () => {
    board([unseated]);
    expect(await exportTrips({ ...request, overrideReason: null })).toEqual({
      blockers: ['1 not seated'],
    });
    expect(saveExport).not.toHaveBeenCalled();

    await exportTrips({ ...request, overrideReason: 'Picked up by a parent' });
    expect(saveExport.mock.calls[0]?.[2]).toMatchObject({ reason: 'Picked up by a parent' });
  });

  it('exports nothing on a day without pickups', async () => {
    board([], [trip('route-1', 0)]);
    expect(await exportTrips({ ...request, overrideReason: null })).toEqual({
      error: 'No pickups to export.',
    });
  });
});
