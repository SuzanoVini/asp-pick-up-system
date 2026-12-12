import { z } from 'zod';
import { editRoute } from '../edit-route';

jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }));
jest.mock('next/server', () => ({ after: (work: () => void) => work() }));
jest.mock('@/asp/_lib/security/authorization', () => ({
  getAuthorizedUser: jest.fn(),
  requireOwner: jest.fn(),
}));
jest.mock('@/asp/_lib/supabase/server', () => ({ createClient: jest.fn() }));
jest.mock('@/asp/_lib/supabase/settings', () => ({
  getSystemSettings: () => Promise.resolve({ routeOriginLat: 1, routeOriginLng: 2 }),
}));
jest.mock('../refresh-distances', () => ({ refreshRouteDistances: jest.fn() }));

const { requireOwner: mockRequireOwner } = jest.requireMock<{ requireOwner: jest.Mock }>(
  '@/asp/_lib/security/authorization'
);
const { refreshRouteDistances: mockMeasure } = jest.requireMock<{
  refreshRouteDistances: jest.Mock<Promise<void>, [unknown, string, unknown]>;
}>('../refresh-distances');

const schema = z.object({ id: z.string() });

describe('editRoute', () => {
  beforeEach(() => jest.resetAllMocks());

  it('passes on what the database says', async () => {
    const work = jest.fn().mockRejectedValue({ code: 'P0001', message: 'No free seats' });
    expect(await editRoute(schema, { id: 'a' }, work)).toEqual({ error: 'No free seats' });
  });

  it('hides any other error', async () => {
    const work = jest.fn().mockRejectedValue({ code: '42703', message: 'column x missing' });
    const { error } = await editRoute(schema, { id: 'a' }, work);
    expect(error).toContain('try again');
  });

  it('rejects a bad request without running it', async () => {
    const work = jest.fn();
    expect(await editRoute(schema, {}, work)).toHaveProperty('error');
    expect(work).not.toHaveBeenCalled();
  });

  it('only lets an owner in', async () => {
    const work = jest.fn();
    mockRequireOwner.mockImplementation(() => {
      throw new Error('Owner access required');
    });
    await expect(editRoute(schema, { id: 'a' }, work)).rejects.toThrow('Owner');
    expect(work).not.toHaveBeenCalled();
  });

  it('measures each trip that changed once, and survives a failure', async () => {
    mockMeasure.mockRejectedValue(new Error('no maps'));
    const work = () => Promise.resolve(['r1', 'r1']);
    expect(await editRoute(schema, { id: 'a' }, work)).toEqual({});
    await new Promise((resolve) => setImmediate(resolve));
    expect(mockMeasure.mock.calls.map((call) => call[1])).toEqual(['r1']);
  });
});
