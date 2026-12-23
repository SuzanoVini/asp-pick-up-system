jest.mock('@/asp/_lib/routes/open-plan', () => ({
  recalculatePlans: jest.fn(),
  openPlan: jest.fn(() => Promise.resolve({ id: 'plan' })),
}));
jest.mock('@/asp/_lib/routes/load-board', () => ({ loadBoard: jest.fn() }));
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }));
jest.mock('@/asp/_lib/supabase/server', () => ({
  createClient: jest.fn(() => Promise.resolve({})),
}));
jest.mock('@/asp/_lib/supabase/settings', () => ({
  getSystemSettings: jest.fn(() => Promise.resolve({})),
}));
jest.mock('@/asp/_lib/supabase/route-stops', () => ({
  assignRouteStudent: jest.fn(),
  getUsualVehicle: jest.fn(() => Promise.resolve(null)),
}));
jest.mock('@/asp/_lib/supabase/renewals', () => ({
  answerRenewal: jest.fn(() => Promise.resolve()),
  getEnrolledStudent: jest.fn(() => Promise.resolve({ id: 'kid', name: 'Kid 1' })),
}));
jest.mock('@/asp/_lib/security/authorization', () => ({
  getAuthorizedUser: jest.fn(() => Promise.resolve({})),
  requireOwner: jest.fn(),
}));

import { loadBoard } from '@/asp/_lib/routes/load-board';
import { openPlan } from '@/asp/_lib/routes/open-plan';
import { answerRenewal } from '@/asp/_lib/supabase/renewals';
import { assignRouteStudent, getUsualVehicle } from '@/asp/_lib/supabase/route-stops';
import { turnedUpAction } from '../turned-up';

const ENROLLMENT = '60000000-0000-4000-8000-000000000001';

/** A trip to the child's school with one free seat and this many boosters to spare. */
const board = (boosterSeats: number, stops = [{ schoolId: 'a' }]) =>
  (loadBoard as jest.Mock).mockResolvedValue({
    view: {
      trips: [
        {
          id: 'trip',
          vehicleName: 'Van',
          isEditable: true,
          boosterSeats,
          boosterRequiredCount: 0,
          vehicleId: 'van',
          stops,
          seats: [
            { seatNumber: 1, occupant: {} },
            { seatNumber: 2, occupant: null },
          ],
        },
      ],
      unroutedStudents: [
        { id: 'other', name: 'Kid 2', schoolId: 'a', needsBooster: false },
        { id: 'kid', name: 'Kid 1', schoolId: 'a', needsBooster: true },
      ],
    },
  });

beforeEach(() => (assignRouteStudent as jest.Mock).mockClear());

it('marks the child as coming and takes the free seat for them', async () => {
  board(1);
  expect(await turnedUpAction(ENROLLMENT, '2027-09-08')).toEqual({
    message: 'Kid 1 is coming: Van, seat 2.',
  });
  expect(answerRenewal).toHaveBeenCalledWith({}, ENROLLMENT, { answer: 'coming', reason: null });
  expect((assignRouteStudent as jest.Mock).mock.calls).toMatchObject([
    [{}, { routeId: 'trip', studentId: 'kid', seatNumber: 2 }],
  ]);
});

it('says so when no trip has a seat or booster for them', async () => {
  board(0);
  const result = await turnedUpAction(ENROLLMENT, '2027-09-08');
  expect(result).toEqual({
    message: 'Kid 1 is coming, but no trip has a seat for them: seat them in Route Management.',
  });
  expect(assignRouteStudent).not.toHaveBeenCalled();
});

it('puts a child in the van they used to ride when it has nobody yet', async () => {
  board(1, []);
  (getUsualVehicle as jest.Mock).mockResolvedValueOnce('van');
  expect(await turnedUpAction(ENROLLMENT, '2027-09-08')).toEqual({
    message: 'Kid 1 is coming: Van, seat 2.',
  });
});

it('only records the answer for a day without routes', async () => {
  (openPlan as jest.Mock).mockResolvedValueOnce(null);
  expect(await turnedUpAction(ENROLLMENT, '2027-09-08')).toEqual({
    message: 'Kid 1 is coming. There are no routes for that day yet.',
  });
});
