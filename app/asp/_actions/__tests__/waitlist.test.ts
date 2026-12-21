jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }));
jest.mock('@/asp/_lib/supabase/server', () => ({
  createClient: jest.fn(() => Promise.resolve({})),
}));
jest.mock('@/asp/_lib/supabase/settings', () => ({
  getSystemSettings: jest.fn(() => Promise.resolve({ timezone: 'UTC', waitlistReplyDays: 7 })),
}));
jest.mock('@/asp/_lib/supabase/waitlist', () => ({
  updateWaitlistEntry: jest.fn(),
  createWaitlistEntry: jest.fn(() => Promise.reject(new Error('insert failed'))),
}));
jest.mock('@/asp/_lib/supabase/waitlist-plan', () => ({
  createProspect: jest.fn(() => Promise.resolve('70000000-0000-4000-8000-000000000001')),
  findSchoolNamed: jest.fn(() => Promise.resolve(null)),
  deleteProspect: jest.fn(() => Promise.resolve()),
  locateProspect: jest.fn(() => Promise.resolve()),
  saveDriveTime: jest.fn(() => Promise.resolve()),
}));
jest.mock('@/asp/waitlist/page/plan/load-plan', () => ({
  // Before placing: the school has no coordinates. After: one drive time to look up.
  loadSchoolsPlan: jest
    .fn()
    .mockResolvedValueOnce({
      plan: { lookups: [], lookupsLeft: 0 },
      coordinates: new Map(),
      prospects: [{ id: 'p1', address: '1 Test Street', lat: null, lng: null }],
    })
    .mockResolvedValue({
      plan: { lookups: [['gym', 'prospect:p1']], lookupsLeft: 1, unplaced: 1 },
      coordinates: new Map([
        ['gym', { lat: 49.1, lng: -123.2 }],
        ['prospect:p1', { lat: 49.2, lng: -123.1 }],
      ]),
      prospects: [],
    }),
}));
jest.mock('@/asp/_lib/security/authorization', () => ({
  getAuthorizedUser: jest.fn(() => Promise.resolve({})),
  requireOwner: jest.fn(),
}));
jest.mock('@/asp/_lib/services/distance', () => ({
  createDistanceService: () => ({
    geocode: (address: string) =>
      Promise.resolve(address === '1 Test Street' ? { lat: 49.2, lng: -123.1 } : null),
    distance: () => Promise.resolve({ km: 4, minutes: 9 }),
  }),
}));

import * as waitlistDb from '@/asp/_lib/supabase/waitlist';
import * as planDb from '@/asp/_lib/supabase/waitlist-plan';
import {
  createWaitlistAction,
  lookUpDriveTimesAction,
  offerWaitlistAction,
  updateWaitlistAction,
} from '../waitlist';

const opened = { school_id: null, prospect_id: null, school_name: null };

const update = waitlistDb.updateWaitlistEntry as jest.Mock;
const entryId = '60000000-0000-4000-8000-000000000001';

describe('waitlist actions', () => {
  beforeEach(() => {
    update.mockReset();
    jest.useFakeTimers().setSystemTime(new Date('2026-12-18T12:00:00Z'));
  });
  afterEach(() => jest.useRealTimers());

  it('offers only a waiting entry, with a date to answer by', async () => {
    update.mockResolvedValueOnce(true);
    expect(await offerWaitlistAction(entryId)).toEqual({});
    expect(update).toHaveBeenCalledWith(
      {},
      entryId,
      { status: 'offered', offered_on: '2026-12-18', reply_by: '2026-12-25' },
      { from: ['waiting'] }
    );
    update.mockResolvedValueOnce(false);
    expect(await offerWaitlistAction(entryId)).toHaveProperty('error._form');
  });

  it('never changes status, and sets a reply-by date only on an offered entry', async () => {
    update.mockResolvedValue(true);
    await updateWaitlistAction(
      entryId,
      {
        child_name: 'Kid One',
        status: 'enrolled',
        reply_by: '2027-01-08',
      } as never,
      opened
    );
    const [details, replyBy] = update.mock.calls as unknown[][];
    expect(details?.[2]).not.toHaveProperty('status');
    expect(details?.[2]).not.toHaveProperty('reply_by');
    // Only if it still points at the school it did when the form was opened.
    expect(details?.[3]).toEqual({ from: ['waiting', 'offered', 'declined'], identity: opened });
    expect(replyBy?.slice(2)).toEqual([
      { reply_by: '2027-01-08' },
      { from: ['offered'], identity: opened },
    ]);
  });

  it('reports a deadline that could not be saved because the offer changed', async () => {
    update.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const result = await updateWaitlistAction(
      entryId,
      { child_name: 'Kid One', reply_by: '2027-01-08' },
      opened
    );
    expect(result).toHaveProperty('error._form');
  });

  it('leaves the deadline alone when the form sends none', async () => {
    update.mockResolvedValue(true);
    await updateWaitlistAction(entryId, { child_name: 'Kid One', reply_by: '' }, opened);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('removes a new school it added when the edit itself is refused', async () => {
    update.mockResolvedValueOnce(false);
    const newSchool = { name: 'School New', address: '1 Test Street', dismissal_time: '15:05' };
    const result = await updateWaitlistAction(
      entryId,
      { child_name: 'Kid One', new_school: newSchool },
      opened
    );
    expect(result).toHaveProperty('error._form');
    expect(planDb.deleteProspect).toHaveBeenCalledWith({}, '70000000-0000-4000-8000-000000000001');
  });

  it('removes a new school it added when saving the entry fails outright', async () => {
    const newSchool = { name: 'School New', address: '1 Test Street', dismissal_time: '15:05' };
    (planDb.deleteProspect as jest.Mock).mockClear();
    await expect(
      createWaitlistAction({ child_name: 'Kid One', new_school: newSchool })
    ).rejects.toThrow('insert failed');
    update.mockRejectedValueOnce(new Error('update failed'));
    await updateWaitlistAction(entryId, { child_name: 'Kid One', new_school: newSchool }, opened);
    expect(planDb.deleteProspect).toHaveBeenCalledTimes(2);
  });

  it('places a school not served yet whose address was not found the first time', async () => {
    const result = await lookUpDriveTimesAction();
    expect(planDb.locateProspect).toHaveBeenCalledWith({}, 'p1', { lat: 49.2, lng: -123.1 });
    // Then the drive time to it is looked up and saved.
    expect(planDb.saveDriveTime).toHaveBeenCalledWith({}, expect.objectContaining({ minutes: 9 }));
    expect(result).toEqual({ looked: 1, failed: 0, left: 0, unplaced: 1 });
  });

  it('reuses a school typed again instead of adding a second one', async () => {
    (planDb.findSchoolNamed as jest.Mock).mockResolvedValueOnce({
      school_id: null,
      prospect_id: '70000000-0000-4000-8000-000000000009',
    });
    (planDb.createProspect as jest.Mock).mockClear();
    (planDb.deleteProspect as jest.Mock).mockClear();
    update.mockResolvedValueOnce(false);
    const newSchool = { name: 'school  new', address: '1 Test Street', dismissal_time: '15:05' };
    await updateWaitlistAction(entryId, { child_name: 'Kid One', new_school: newSchool }, opened);
    expect(planDb.createProspect).not.toHaveBeenCalled();
    expect((update.mock.calls.at(-1) as unknown[] | undefined)?.[2]).toMatchObject({
      prospect_id: '70000000-0000-4000-8000-000000000009',
    });
    // A refused edit never removes a school it didn't create.
    expect(planDb.deleteProspect).not.toHaveBeenCalled();
  });

  it('takes the corrected address of a new school that was never placed on the map', async () => {
    (planDb.findSchoolNamed as jest.Mock).mockResolvedValueOnce({
      school_id: null,
      prospect_id: '70000000-0000-4000-8000-000000000009',
      unplaced: true,
    });
    (planDb.locateProspect as jest.Mock).mockClear();
    update.mockResolvedValueOnce(true);
    const newSchool = { name: 'School New', address: '1 Test Street', dismissal_time: '15:05' };
    await updateWaitlistAction(entryId, { child_name: 'Kid One', new_school: newSchool }, opened);
    expect(planDb.locateProspect).toHaveBeenCalledWith({}, '70000000-0000-4000-8000-000000000009', {
      address: '1 Test Street',
      lat: 49.2,
      lng: -123.1,
    });
  });

  it('leaves the address of a shared school alone when the edit itself is refused', async () => {
    (planDb.findSchoolNamed as jest.Mock).mockResolvedValueOnce({
      school_id: null,
      prospect_id: '70000000-0000-4000-8000-000000000009',
      unplaced: true,
    });
    (planDb.locateProspect as jest.Mock).mockClear();
    update.mockResolvedValueOnce(false);
    const newSchool = { name: 'School New', address: '2 Other Street', dismissal_time: '15:05' };
    await updateWaitlistAction(entryId, { child_name: 'Kid One', new_school: newSchool }, opened);
    expect(planDb.locateProspect).not.toHaveBeenCalled();
  });

  it('still reports a saved entry when correcting the shared school address fails', async () => {
    (planDb.findSchoolNamed as jest.Mock).mockResolvedValueOnce({
      school_id: null,
      prospect_id: '70000000-0000-4000-8000-000000000009',
      unplaced: true,
    });
    (waitlistDb.createWaitlistEntry as jest.Mock).mockResolvedValueOnce({ id: 'saved' });
    (planDb.locateProspect as jest.Mock).mockRejectedValueOnce(new Error('update failed'));
    const newSchool = { name: 'School New', address: '1 Test Street', dismissal_time: '15:05' };
    const result = await createWaitlistAction({ child_name: 'Kid One', new_school: newSchool });
    // Saved once: nothing for the owner to retry into a duplicate.
    expect(result).toEqual({ data: { id: 'saved' } });
  });
});
