'use server';

import { revalidatePath } from 'next/cache';
import type { z as zod } from 'zod';
import { z } from 'zod';
import { logger } from '@/asp/_lib/logger';
import { type WaitlistChildInput, waitlistChildSchema } from '@/asp/_lib/schemas/add-child';
import { type WaitlistEntryInput, waitlistEntrySchema } from '@/asp/_lib/schemas/waitlist';
import { getAuthorizedUser, requireOwner } from '@/asp/_lib/security/authorization';
import { createDistanceService } from '@/asp/_lib/services/distance';
import { saveChild } from '@/asp/_lib/services/save-child';
import { loadYear } from '@/asp/_lib/services/school-year';
import type { Db } from '@/asp/_lib/supabase/db';
import { createClient } from '@/asp/_lib/supabase/server';
import { getSystemSettings } from '@/asp/_lib/supabase/settings';
import * as waitlistDb from '@/asp/_lib/supabase/waitlist';
import {
  createProspect,
  deleteProspect,
  findSchoolNamed,
  locateProspect,
} from '@/asp/_lib/supabase/waitlist-plan';
import { addDays, todayInTimeZone } from '@/asp/_lib/utils/dates';
import { loadPlanInputs, planFrom } from '@/asp/waitlist/page/plan/load-plan';

type Parsed = zod.infer<typeof waitlistEntrySchema>;

/**
 * The entry as stored: a new school not served yet is added first (and found on the map, when a
 * Google key is set), so the entry points at exactly one school.
 */
async function relocate(supabase: Db, corrected: Corrected) {
  if (!corrected) {
    return;
  }
  const at = await createDistanceService(supabase)
    .geocode(corrected.address)
    .catch(() => null);
  // The entry has already saved: a failure here is logged, not reported as a failed save.
  await locateProspect(supabase, corrected.prospectId, {
    address: corrected.address,
    lat: at?.lat ?? null,
    lng: at?.lng ?? null,
  }).catch((error: unknown) => logger.error('Could not save the corrected school address', error));
}

type Corrected = { prospectId: string; address: string } | null;

async function withSchool(supabase: Db, { newSchool, ...entry }: Parsed) {
  if (!newSchool) {
    return { entry: { ...entry, school_name: null }, created: null, corrected: null as Corrected };
  }
  // Owners only, before any paid map lookup.
  requireOwner(await getAuthorizedUser(supabase));
  // A school typed again (by another family, say) is the same school, not a new one.
  const known = await findSchoolNamed(supabase, newSchool.name);
  if (known) {
    // One whose address was never found on the map takes the address typed now, but only once
    // the entry itself has saved (the caller runs relocate then).
    const corrected: Corrected =
      'unplaced' in known && known.unplaced
        ? { prospectId: known.prospect_id, address: newSchool.address }
        : null;
    return {
      entry: {
        ...entry,
        school_id: known.school_id,
        prospect_id: known.prospect_id,
        school_name: null,
      },
      created: null,
      corrected,
    };
  }
  const at = await createDistanceService(supabase)
    .geocode(newSchool.address)
    .catch(() => null);
  const prospectId = await createProspect(supabase, {
    ...newSchool,
    lat: at?.lat ?? null,
    lng: at?.lng ?? null,
  });
  return {
    entry: { ...entry, school_id: null, prospect_id: prospectId, school_name: null },
    created: prospectId,
    corrected: null as Corrected,
  };
}

const CHANGED = { error: { _form: ['This entry changed meanwhile. Reload the page.'] } };
const id = z.guid();
const identitySchema = z.object({
  school_id: id.nullable(),
  prospect_id: id.nullable(),
  school_name: z.string().nullable(),
});

export async function createWaitlistAction(form: WaitlistEntryInput) {
  const parsed = waitlistEntrySchema.safeParse(form);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }
  // A new entry is always waiting; reply_by only means something once it is offered.
  const supabase = await createClient();
  const { year } = await loadYear(supabase);
  const { entry: withReply, created, corrected } = await withSchool(supabase, parsed.data);
  const { reply_by: _replyBy, ...entry } = withReply;
  const data = await waitlistDb
    .createWaitlistEntry(supabase, { ...entry, school_year_id: year.id })
    .catch(async (error) => {
      await forgetNewSchool(supabase, created);
      throw error;
    });
  await relocate(supabase, corrected);
  revalidatePath('/asp/waitlist');
  return { data };
}

/** A school not served yet that this save created, then failed: it isn't left behind. */
async function forgetNewSchool(supabase: Db, created: string | null) {
  if (created) {
    await deleteProspect(supabase, created).catch(() => undefined);
  }
}

/** A new reply-by date, only while the entry is offered and still at the school just saved. */
function saveDeadline(
  supabase: Db,
  entryId: string,
  saved: Partial<waitlistDb.Identity>,
  replyBy: string
) {
  return waitlistDb.updateWaitlistEntry(
    supabase,
    entryId,
    { reply_by: replyBy },
    {
      from: ['offered'],
      identity: {
        school_id: saved.school_id ?? null,
        prospect_id: saved.prospect_id ?? null,
        school_name: null,
      },
    }
  );
}

/**
 * Changes an entry's details. Never its status, and never an enrolled entry. The reply-by date only
 * changes on an entry that is offered right now, and never to blank: a form opened before someone
 * else made the offer can't wipe its deadline.
 */
export async function updateWaitlistAction(
  entryId: string,
  form: WaitlistEntryInput,
  opened: waitlistDb.Identity
) {
  const parsed = waitlistEntrySchema.safeParse(form);
  const identity = identitySchema.safeParse(opened);
  if (!parsed.success || !id.safeParse(entryId).success || !identity.success) {
    return { error: parsed.error?.flatten().fieldErrors ?? CHANGED.error };
  }
  const supabase = await createClient();
  const { entry: withReply, created, corrected } = await withSchool(supabase, parsed.data);
  const { reply_by: replyBy, ...details } = withReply;
  // Saved only if the entry still points at the school it did when the form was opened.
  const saved = await waitlistDb
    .updateWaitlistEntry(supabase, entryId, details, {
      from: ['waiting', 'offered', 'declined'],
      identity: identity.data,
    })
    .catch(() => false);
  if (saved) {
    await relocate(supabase, corrected);
  } else {
    // Refused or failed: a new school added just for this edit isn't left behind.
    await forgetNewSchool(supabase, created);
  }
  const deadlineSaved =
    !(saved && replyBy) || (await saveDeadline(supabase, entryId, details, replyBy));
  revalidatePath('/asp/waitlist');
  return saved && deadlineSaved ? {} : CHANGED;
}

/**
 * Runs something that takes a waiting entry off the list. Its place in line is noted on it first, so
 * the database can move up the families held by hand below it as the entry leaves; if it doesn't
 * leave after all, the note is taken back. With nobody held in place there is nothing to do.
 */
async function leaving<T>(
  supabase: Db,
  entryId: string,
  run: () => Promise<T>,
  left: (result: T) => boolean
): Promise<T> {
  const inputs = await loadPlanInputs(supabase);
  const held = inputs.entries.some((e) => e.status === 'waiting' && e.manual_position !== null);
  const place = held ? planFrom(inputs).plan.places[entryId] : undefined;
  if (place === undefined) {
    return run();
  }
  const note = (position: number | null) =>
    waitlistDb.updateWaitlistEntry(
      supabase,
      entryId,
      { manual_position: position },
      { from: ['waiting'] }
    );
  const before = inputs.entries.find((e) => e.id === entryId)?.manual_position ?? null;
  await note(place);
  let gone = false;
  try {
    const result = await run();
    gone = left(result);
    return result;
  } finally {
    if (!gone) {
      await note(before);
    }
  }
}

/** Offers a waiting entry a place, with a date to answer by. */
export async function offerWaitlistAction(entryId: string) {
  const supabase = await createClient();
  const { timezone, waitlistReplyDays } = await getSystemSettings(supabase);
  const today = todayInTimeZone(timezone);
  const offer = { offered_on: today, reply_by: addDays(today, waitlistReplyDays) };
  const offered = await leaving(
    supabase,
    entryId,
    () =>
      waitlistDb.updateWaitlistEntry(
        supabase,
        entryId,
        { status: 'offered', ...offer },
        { from: ['waiting'] }
      ),
    (done) => done
  );
  revalidatePath('/asp/waitlist');
  return offered ? {} : CHANGED;
}

export async function declineWaitlistAction(entryId: string) {
  const supabase = await createClient();
  const declined = await leaving(
    supabase,
    entryId,
    () =>
      waitlistDb.updateWaitlistEntry(
        supabase,
        entryId,
        { status: 'declined' },
        { from: ['waiting', 'offered'] }
      ),
    (done) => done
  );
  revalidatePath('/asp/waitlist');
  return declined ? {} : CHANGED;
}

const positionSchema = z.number().int().min(1).max(10_000).nullable();

/** Puts a waiting entry at a place in line by hand, or (null) back where the rules put it. */
export async function moveWaitlistAction(entryId: string, position: number | null) {
  if (!id.safeParse(entryId).success || !positionSchema.safeParse(position).success) {
    return CHANGED;
  }
  const supabase = await createClient();
  requireOwner(await getAuthorizedUser(supabase));
  let moved: boolean;
  if (position === null) {
    moved = await waitlistDb.updateWaitlistEntry(
      supabase,
      entryId,
      { manual_position: null },
      { from: ['waiting'] }
    );
  } else {
    // ponytail: the list is checked again as it is saved, but not the children's details or the
    // routes. An edit in that instant can leave a neighbour one place off, put back by moving it.
    const inputs = await loadPlanInputs(supabase);
    const { places } = planFrom(inputs).plan;
    const waiting = inputs.entries.filter((entry) => entry.status === 'waiting');
    const seen = Object.fromEntries(waiting.map((entry) => [entry.id, entry.manual_position]));
    const from = places[entryId];
    // Past the end of the list means last.
    const to = Math.min(position, Object.keys(places).length);
    moved =
      from !== undefined &&
      (await waitlistDb.moveOnWaitlist(supabase, entryId, { from, to, seen }));
  }
  revalidatePath('/asp/waitlist');
  return moved ? {} : CHANGED;
}

/** Adds the child from a waiting or offered entry and marks the entry enrolled, together. */
export async function enrollFromWaitlistAction(
  entryId: string,
  form: WaitlistChildInput,
  opened: waitlistDb.Identity
) {
  const parsed = waitlistChildSchema.safeParse(form);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }
  const identity = identitySchema.safeParse(opened);
  if (!id.safeParse(entryId).success || !identity.success) {
    return CHANGED;
  }
  // The database refuses if the entry's school changed since this form was opened.
  const result = await leaving(
    await createClient(),
    entryId,
    () =>
      saveChild(parsed.data, (supabase, child) =>
        waitlistDb.enrollFromWaitlist(supabase, { id: entryId, opened: identity.data }, child)
      ),
    (saved) => !('error' in saved)
  );
  revalidatePath('/asp/waitlist');
  return result;
}

export async function deleteWaitlistAction(entryId: string) {
  const supabase = await createClient();
  await leaving(
    supabase,
    entryId,
    () => waitlistDb.deleteWaitlistEntry(supabase, entryId),
    () => true
  );
  revalidatePath('/asp/waitlist');
}
