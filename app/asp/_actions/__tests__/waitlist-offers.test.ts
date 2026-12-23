jest.mock('@/asp/_lib/routes/open-plan', () => ({ recalculatePlans: jest.fn() }));
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }));
jest.mock('@/asp/_lib/supabase/server', () => ({
  createClient: jest.fn(() => Promise.resolve({})),
}));
jest.mock('@/asp/_lib/supabase/waitlist', () => ({
  getEntryYear: jest.fn(() => Promise.resolve('2026')),
  offerPlace: jest.fn(() => Promise.resolve(true)),
  acceptRequest: jest.fn(() => Promise.resolve(true)),
}));
jest.mock('@/asp/waitlist/page/plan/load-plan', () => ({
  loadPlanInputs: jest.fn(),
  planFrom: jest.fn(),
}));
jest.mock('@/asp/_lib/security/authorization', () => ({
  getAuthorizedUser: jest.fn(() => Promise.resolve({})),
  requireOwner: jest.fn(),
}));

import * as waitlistDb from '@/asp/_lib/supabase/waitlist';
import { loadPlanInputs, planFrom } from '@/asp/waitlist/page/plan/load-plan';
import { acceptRequestAction, offerPlaceAction } from '../waitlist-offers';

const entryId = '60000000-0000-4000-8000-000000000001';

describe('offering a place', () => {
  const seats = (...days: string[]) =>
    (planFrom as jest.Mock).mockReturnValue({
      plan: {
        places: { [entryId]: 3 },
        fits: {
          [entryId]: {
            child: entryId,
            waitsForSchool: false,
            days: ['Mon', 'Tue'].map((day) => ({ day, seat: days.includes(day) ? {} : null })),
          },
        },
      },
    });
  beforeEach(() => {
    (waitlistDb.offerPlace as jest.Mock).mockClear();
    (loadPlanInputs as jest.Mock).mockResolvedValue({
      stamp: 's1',
      entries: [{ id: entryId, status: 'waiting' }],
      settings: { waitlistReplyDays: 7 },
      choice: { today: '2027-03-01' },
    });
  });

  it('offers the days chosen, on what the seats rest on', async () => {
    seats('Mon');
    expect(await offerPlaceAction(entryId, { days: ['Mon'], seen: ['Mon'] })).toEqual({});
    expect(waitlistDb.offerPlace).toHaveBeenCalledWith({}, entryId, {
      days: ['Mon'],
      replyBy: '2027-03-08',
      stamp: 's1',
      place: 3,
    });
  });

  it("accepts a new school by what is free once the child's own seat is given up", async () => {
    const enrolled = [
      { student_id: 'a', school_id: 'old', end_date: '2027-06-30', status: 'active' },
    ];
    const asks = { id: entryId, status: 'waiting', student_id: 'a', school_id: 'new' };
    (loadPlanInputs as jest.Mock).mockResolvedValue({
      stamp: 's1',
      enrolled,
      entries: [{ ...asks, wanted_days: ['Mon'] }],
      year: { ends_on: '2027-06-30' },
    });
    (planFrom as jest.Mock).mockImplementation((inputs: { enrolled: unknown[] }) => ({
      plan: {
        places: { [entryId]: 3 },
        fits: {
          [entryId]: {
            waitsForSchool: false,
            days: [{ day: 'Mon', seat: inputs.enrolled.length === 0 ? {} : null }],
          },
        },
      },
    }));
    const form = { days: ['Mon' as const], from: '' };
    expect(await acceptRequestAction(entryId, { ...form, seen: [] })).toHaveProperty('error');
    expect(await acceptRequestAction(entryId, { ...form, seen: ['Mon'] })).toEqual({});
    expect(waitlistDb.acceptRequest).toHaveBeenCalledTimes(1);
  });

  it('offers nothing when the answer changed, or changes while saving', async () => {
    seats('Tue');
    const { error } = await offerPlaceAction(entryId, { days: ['Mon'], seen: ['Mon'] });
    expect(error).toMatch('now there is a seat on Tue');
    expect(waitlistDb.offerPlace).not.toHaveBeenCalled();
    (waitlistDb.offerPlace as jest.Mock).mockResolvedValueOnce(false);
    const taken = await offerPlaceAction(entryId, { days: ['Tue'], seen: ['Tue'] });
    expect(taken.error).toMatch('Nothing was saved');
  });
});
