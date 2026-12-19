jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }));
jest.mock('@/asp/_lib/supabase/server', () => ({
  createClient: jest.fn(() => Promise.resolve({})),
}));
jest.mock('@/asp/_lib/supabase/settings', () => ({
  getSystemSettings: jest.fn(() => Promise.resolve({ timezone: 'UTC', waitlistReplyDays: 7 })),
}));
jest.mock('@/asp/_lib/supabase/waitlist', () => ({ updateWaitlistEntry: jest.fn() }));

import * as waitlistDb from '@/asp/_lib/supabase/waitlist';
import { offerWaitlistAction, updateWaitlistAction } from '../waitlist';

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
      ['waiting']
    );
    update.mockResolvedValueOnce(false);
    expect(await offerWaitlistAction(entryId)).toHaveProperty('error._form');
  });

  it('never changes status, and sets a reply-by date only on an offered entry', async () => {
    update.mockResolvedValue(true);
    await updateWaitlistAction(entryId, {
      child_name: 'Kid One',
      status: 'enrolled',
      reply_by: '2027-01-08',
    } as never);
    const [details, replyBy] = update.mock.calls as unknown[][];
    expect(details?.[2]).not.toHaveProperty('status');
    expect(details?.[2]).not.toHaveProperty('reply_by');
    expect(details?.[3]).toEqual(['waiting', 'offered', 'declined']);
    expect(replyBy?.slice(2)).toEqual([{ reply_by: '2027-01-08' }, ['offered']]);
  });

  it('reports a deadline that could not be saved because the offer changed', async () => {
    update.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const result = await updateWaitlistAction(entryId, {
      child_name: 'Kid One',
      reply_by: '2027-01-08',
    });
    expect(result).toHaveProperty('error._form');
  });

  it('leaves the deadline alone when the form sends none', async () => {
    update.mockResolvedValue(true);
    await updateWaitlistAction(entryId, { child_name: 'Kid One', reply_by: '' });
    expect(update).toHaveBeenCalledTimes(1);
  });
});
