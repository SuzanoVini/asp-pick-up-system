jest.mock('@/asp/_lib/services/school-year', () => ({
  loadYear: () =>
    Promise.resolve({
      year: { id: 'year' },
      today: '2027-03-01',
      years: [
        {
          id: '80000000-0000-4000-8000-000000000001',
          starts_on: '2026-09-01',
          ends_on: '2027-06-30',
        },
        {
          id: '80000000-0000-4000-8000-000000000002',
          starts_on: '2027-09-01',
          ends_on: '2028-06-30',
        },
      ],
    }),
}));
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }));
jest.mock('@/asp/_lib/supabase/server', () => ({
  createClient: jest.fn(() => Promise.resolve({})),
}));
jest.mock('@/asp/_lib/supabase/settings', () => ({
  getSystemSettings: jest.fn(() => Promise.resolve({ timezone: 'UTC', waitlistReplyDays: 7 })),
}));
jest.mock('@/asp/_lib/supabase/waitlist', () => ({
  updateWaitlistEntry: jest.fn(),
  moveOnWaitlist: jest.fn(() => Promise.resolve(true)),
  deleteWaitlistEntry: jest.fn(() => Promise.resolve()),
  getEntryYear: jest.fn(() => Promise.resolve('2026')),
  updateTwinContacts: jest.fn(() => Promise.resolve()),
  createWaitlistEntries: jest.fn(() => Promise.reject(new Error('insert failed'))),
}));
jest.mock('@/asp/_lib/supabase/waitlist-plan', () => ({
  createProspect: jest.fn(() => Promise.resolve('70000000-0000-4000-8000-000000000001')),
  findSchoolNamed: jest.fn(() => Promise.resolve(null)),
  deleteProspect: jest.fn(() => Promise.resolve()),
  locateProspect: jest.fn(() => Promise.resolve()),
}));
jest.mock('@/asp/waitlist/page/plan/load-plan', () => ({
  loadPlanInputs: jest.fn(() => Promise.resolve({ entries: [], schools: [], prospects: [] })),
  planFrom: jest.fn(),
}));
jest.mock('@/asp/waitlist/page/plan/measure', () => ({ measureDrives: jest.fn() }));
jest.mock('@/asp/_lib/security/authorization', () => ({
  getAuthorizedUser: jest.fn(() => Promise.resolve({})),
  requireOwner: jest.fn(),
}));
jest.mock('@/asp/_lib/services/distance', () => ({
  hasMapsKey: () => true,
  MapLimitError: class extends Error {},
  createDistanceService: () => ({
    geocode: (address: string) =>
      Promise.resolve(address === '1 Test Street' ? { lat: 49.2, lng: -123.1 } : null),
    distance: () => Promise.resolve({ km: 4, minutes: 9 }),
  }),
}));

import * as waitlistDb from '@/asp/_lib/supabase/waitlist';
import * as planDb from '@/asp/_lib/supabase/waitlist-plan';
import { loadPlanInputs, planFrom } from '@/asp/waitlist/page/plan/load-plan';
import { measureDrives } from '@/asp/waitlist/page/plan/measure';
import {
  createWaitlistAction,
  declineWaitlistAction,
  deleteWaitlistAction,
  moveWaitlistAction,
  updateWaitlistAction,
} from '../waitlist';
import { checkSchoolAction } from '../waitlist-check';

const opened = { school_id: null, prospect_id: null, school_name: null };

const update = waitlistDb.updateWaitlistEntry as jest.Mock;
const entryId = '60000000-0000-4000-8000-000000000001';

describe('waitlist actions', () => {
  beforeEach(() => {
    update.mockReset();
    jest.useFakeTimers().setSystemTime(new Date('2026-12-18T12:00:00Z'));
  });
  afterEach(() => jest.useRealTimers());

  it('declines only an open entry', async () => {
    update.mockResolvedValueOnce(true);
    expect(await declineWaitlistAction(entryId)).toEqual({});
    expect(update).toHaveBeenCalledWith(
      {},
      entryId,
      { status: 'declined' },
      { from: ['waiting', 'offered'] }
    );
    update.mockResolvedValueOnce(false);
    expect(await declineWaitlistAction(entryId)).toHaveProperty('error._form');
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
    (waitlistDb.createWaitlistEntries as jest.Mock).mockResolvedValueOnce(undefined);
    (planDb.locateProspect as jest.Mock).mockRejectedValueOnce(new Error('update failed'));
    const newSchool = { name: 'School New', address: '1 Test Street', dismissal_time: '15:05' };
    const result = await createWaitlistAction({ child_name: 'Kid One', new_school: newSchool });
    // Saved once: nothing for the owner to retry into a duplicate.
    expect(result).toEqual({});
  });
});

describe('places in line', () => {
  const waiting = (manual: number | null) => ({
    entries: [{ id: entryId, status: 'waiting', manual_position: manual }],
    schools: [],
    prospects: [],
  });
  const at = (place: number) =>
    (planFrom as jest.Mock).mockReturnValue({ plan: { places: { [entryId]: place, other: 1 } } });
  beforeEach(() => {
    update.mockReset().mockResolvedValue(true);
    (waitlistDb.moveOnWaitlist as jest.Mock).mockClear();
  });

  it('moves from the current place, and past the end means last', async () => {
    at(2);
    (loadPlanInputs as jest.Mock).mockResolvedValueOnce(waiting(5));
    expect(await moveWaitlistAction(entryId, 99)).toEqual({});
    expect(waitlistDb.moveOnWaitlist).toHaveBeenCalledWith({}, entryId, {
      from: 2,
      to: 2,
      seen: { [entryId]: 5 },
    });
    expect(await moveWaitlistAction(entryId, 0)).toHaveProperty('error');
    expect(waitlistDb.moveOnWaitlist).toHaveBeenCalledTimes(1);
  });

  it('goes back to automatic only while still waiting', async () => {
    await moveWaitlistAction(entryId, null);
    expect(update).toHaveBeenCalledWith(
      {},
      entryId,
      { manual_position: null },
      { from: ['waiting'] }
    );
  });

  it('notes the place before a family leaves, and takes it back if it does not', async () => {
    at(2);
    (loadPlanInputs as jest.Mock).mockResolvedValue(waiting(5));
    const changes = () => (update.mock.calls as unknown[][]).map((call) => call[2]);
    await declineWaitlistAction(entryId);
    expect(changes()).toEqual([{ manual_position: 2 }, { status: 'declined' }]);
    update.mockClear();
    update.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect(await declineWaitlistAction(entryId)).toHaveProperty('error');
    expect(changes().at(-1)).toEqual({ manual_position: 5 });
    update.mockClear();
    (waitlistDb.deleteWaitlistEntry as jest.Mock).mockRejectedValueOnce(new Error('no'));
    await expect(deleteWaitlistAction(entryId)).rejects.toThrow('no');
    expect(changes()).toEqual([{ manual_position: 2 }, { manual_position: 5 }]);
  });
});

describe('checking a school for a family that is asking', () => {
  const ask = { intended_days: ['Mon' as const] };
  const newSchool = { name: 'School New', address: '1 Test Street', dismissal_time: '15:05' };

  it('plans with the family counted in and stores nothing about it', async () => {
    (planDb.createProspect as jest.Mock).mockClear();
    (waitlistDb.createWaitlistEntries as jest.Mock).mockClear();
    (measureDrives as jest.Mock).mockResolvedValueOnce({
      plan: {
        fits: { lead: { child: 'lead', waitsForSchool: true, days: [] } },
        places: { a: 1, lead: 2 },
        schools: [{ key: 'prospect:lead', demand: 1, enrolled: 0 }],
        unlocated: [],
        gymLocated: true,
      },
      inputs: { schools: [], prospects: [] },
      measured: { left: 0 },
    });
    const answer = await checkSchoolAction({ ...ask, new_school: newSchool });
    expect(answer.result).toMatchObject({ place: 2, waiting: 2, children: 1, located: true });
    expect(measureDrives).toHaveBeenCalledWith(
      {},
      {
        entry: expect.objectContaining({ prospect_id: 'lead', intended_days: ['Mon'] }) as unknown,
        prospect: expect.objectContaining({ lat: 49.2, lng: -123.1 }) as unknown,
      },
      undefined
    );
    expect(planDb.createProspect).not.toHaveBeenCalled();
    expect(waitlistDb.createWaitlistEntries).not.toHaveBeenCalled();
  });

  it('asks for a school, a day and an address Google knows', async () => {
    expect((await checkSchoolAction(ask)).error).toBe('Choose a school');
    const days = { new_school: newSchool, intended_days: [] };
    expect((await checkSchoolAction(days)).error).toBe('Pick a day');
    const lost = { ...ask, new_school: { ...newSchool, address: 'Nowhere' } };
    expect((await checkSchoolAction(lost)).error).toMatch("couldn't find that address");
  });
});

describe('the lists a new family goes on', () => {
  const [now, next] = [1, 2].map((n) => `80000000-0000-4000-8000-00000000000${n}`) as [
    string,
    string,
  ];
  const saved = () =>
    ((waitlistDb.createWaitlistEntries as jest.Mock).mock.calls as unknown[][]).at(
      -1
    )?.[1] as object[];
  beforeEach(() =>
    (waitlistDb.createWaitlistEntries as jest.Mock).mockResolvedValueOnce(undefined)
  );

  it('ties the entries for two years, and starts later only in the year of that date', async () => {
    const form = { child_name: 'Kid One', school_years: [now, next], start_on: '2027-10-04' };
    expect(await createWaitlistAction(form)).toEqual({});
    const [first, second] = saved() as { request_id: string }[];
    expect(first).toMatchObject({ school_year_id: now, start_on: null });
    expect(second).toMatchObject({ school_year_id: next, start_on: '2027-10-04' });
    expect(first?.request_id).toBeTruthy();
    expect(second?.request_id).toBe(first?.request_id);
  });

  it('refuses a start outside the year', async () => {
    const form = { child_name: 'Kid One', school_years: [now], start_on: '2027-07-04' };
    expect(await createWaitlistAction(form)).toHaveProperty('error.start_on');
  });
});
