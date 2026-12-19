'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { type WaitlistChildInput, waitlistChildSchema } from '@/asp/_lib/schemas/add-child';
import { type WaitlistEntryInput, waitlistEntrySchema } from '@/asp/_lib/schemas/waitlist';
import { saveChild } from '@/asp/_lib/services/save-child';
import { createClient } from '@/asp/_lib/supabase/server';
import { getSystemSettings } from '@/asp/_lib/supabase/settings';
import * as waitlistDb from '@/asp/_lib/supabase/waitlist';
import { addDays, todayInTimeZone } from '@/asp/_lib/utils/dates';

const CHANGED = { error: { _form: ['This entry changed meanwhile. Reload the page.'] } };
const id = z.guid();

export async function createWaitlistAction(form: WaitlistEntryInput) {
  const parsed = waitlistEntrySchema.safeParse(form);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }
  // A new entry is always waiting; reply_by only means something once it is offered.
  const { reply_by: _replyBy, ...entry } = parsed.data;
  const data = await waitlistDb.createWaitlistEntry(await createClient(), entry);
  revalidatePath('/asp/waitlist');
  return { data };
}

/**
 * Changes an entry's details. Never its status, and never an enrolled entry. The reply-by date only
 * changes on an entry that is offered right now, and never to blank: a form opened before someone
 * else made the offer can't wipe its deadline.
 */
export async function updateWaitlistAction(entryId: string, form: WaitlistEntryInput) {
  const parsed = waitlistEntrySchema.safeParse(form);
  if (!parsed.success || !id.safeParse(entryId).success) {
    return { error: parsed.error?.flatten().fieldErrors ?? CHANGED.error };
  }
  const supabase = await createClient();
  const { reply_by: replyBy, ...details } = parsed.data;
  const saved = await waitlistDb.updateWaitlistEntry(supabase, entryId, details, [
    'waiting',
    'offered',
    'declined',
  ]);
  const deadlineSaved =
    !(saved && replyBy) ||
    (await waitlistDb.updateWaitlistEntry(supabase, entryId, { reply_by: replyBy }, ['offered']));
  revalidatePath('/asp/waitlist');
  return saved && deadlineSaved ? {} : CHANGED;
}

/** Offers a waiting entry a place, with a date to answer by. */
export async function offerWaitlistAction(entryId: string) {
  const supabase = await createClient();
  const { timezone, waitlistReplyDays } = await getSystemSettings(supabase);
  const today = todayInTimeZone(timezone);
  const offered = await waitlistDb.updateWaitlistEntry(
    supabase,
    entryId,
    { status: 'offered', offered_on: today, reply_by: addDays(today, waitlistReplyDays) },
    ['waiting']
  );
  revalidatePath('/asp/waitlist');
  return offered ? {} : CHANGED;
}

export async function declineWaitlistAction(entryId: string) {
  const supabase = await createClient();
  const declined = await waitlistDb.updateWaitlistEntry(supabase, entryId, { status: 'declined' }, [
    'waiting',
    'offered',
  ]);
  revalidatePath('/asp/waitlist');
  return declined ? {} : CHANGED;
}

/** Adds the child from a waiting or offered entry and marks the entry enrolled, together. */
export async function enrollFromWaitlistAction(entryId: string, form: WaitlistChildInput) {
  const parsed = waitlistChildSchema.safeParse(form);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }
  if (!id.safeParse(entryId).success) {
    return CHANGED;
  }
  const result = await saveChild(parsed.data, (supabase, child) =>
    waitlistDb.enrollFromWaitlist(supabase, entryId, child)
  );
  revalidatePath('/asp/waitlist');
  return result;
}

export async function deleteWaitlistAction(entryId: string) {
  await waitlistDb.deleteWaitlistEntry(await createClient(), entryId);
  revalidatePath('/asp/waitlist');
}
