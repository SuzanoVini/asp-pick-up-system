'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { recalculatePlans } from '@/asp/_lib/routes/open-plan';
import {
  type AcceptInput,
  acceptSchema,
  type OfferInput,
  offerSchema,
} from '@/asp/_lib/schemas/waitlist';
import { getAuthorizedUser, requireOwner } from '@/asp/_lib/security/authorization';
import type { Db } from '@/asp/_lib/supabase/db';
import { refusable } from '@/asp/_lib/supabase/errors';
import { createClient } from '@/asp/_lib/supabase/server';
import { acceptRequest, getEntryYear, offerPlace } from '@/asp/_lib/supabase/waitlist';
import { addDays } from '@/asp/_lib/utils/dates';
import { loadPlanInputs, type PlanInputs, planFrom } from '@/asp/waitlist/page/plan/load-plan';
import { daysWithSeat, judged, whoseSeat } from '@/asp/waitlist/page/plan/outlook';

const id = z.guid();

async function ownerClient() {
  const supabase = await createClient();
  requireOwner(await getAuthorizedUser(supabase));
  return supabase;
}

const TAKEN = 'Something else was saved meanwhile. Nothing was saved here: check the days again.';

/**
 * Works out again who fits before giving a place. When it isn't what the owner saw, or a seat goes
 * while saving, nothing is saved and the page shows the new answer.
 */
async function givePlace(
  entryId: string,
  seen: string[],
  give: (
    supabase: Db,
    on: { stamp: string; place: number | undefined; inputs: PlanInputs }
  ) => Promise<boolean>
) {
  const supabase = await ownerClient();
  const inputs = await loadPlanInputs(supabase, await getEntryYear(supabase, entryId));
  const { plan } = planFrom(inputs);
  const entry = inputs.entries.find((item) => item.id === entryId);
  const planWith = (enrolled: PlanInputs['enrolled']) => planFrom({ ...inputs, enrolled }).plan;
  const now = daysWithSeat(entry && judged(entry, inputs, { now: plan, planWith }));
  if ([...now].sort().join() !== [...seen].sort().join()) {
    revalidatePath('/asp/waitlist');
    const fits = now.length > 0 ? `there is a seat on ${now.join(', ')}` : 'there is no seat';
    return { error: `The answer changed since you opened this: now ${fits}. Nothing was saved.` };
  }
  const given = await refusable(() =>
    give(supabase, { stamp: inputs.stamp, place: plan.places[entryId], inputs })
  );
  revalidatePath('/asp', 'layout');
  if ('error' in given) {
    return { error: given.error?._form?.[0] ?? 'Could not save. Try again.' };
  }
  return given.data ? { supabase } : { error: TAKEN };
}

/** Offers a waiting family some or all of their days, with a date to answer by. */
export async function offerPlaceAction(entryId: string, form: OfferInput) {
  const parsed = offerSchema.safeParse(form);
  if (!(id.safeParse(entryId).success && parsed.success)) {
    return { error: parsed.error?.issues[0]?.message ?? 'Check the form.' };
  }
  const { days, seen } = parsed.data;
  const { error } = await givePlace(entryId, seen, (supabase, { inputs, ...on }) => {
    const { settings, choice } = inputs;
    const replyBy = addDays(choice.today, settings.waitlistReplyDays);
    return offerPlace(supabase, entryId, { days, replyBy, ...on });
  });
  return error ? { error } : {};
}

/** Gives an enrolled child what they asked for, or part of it, in place of the seat they have. */
export async function acceptRequestAction(entryId: string, form: AcceptInput) {
  const parsed = acceptSchema.safeParse(form);
  if (!(id.safeParse(entryId).success && parsed.success)) {
    return { error: parsed.error?.issues[0]?.message ?? 'Check the form.' };
  }
  const { days, from, seen } = parsed.data;
  const { error, supabase } = await givePlace(entryId, seen, (db, { stamp, place }) =>
    acceptRequest(db, entryId, { days, from: from ?? null, stamp, place })
  );
  if (error || !supabase) {
    return { error };
  }
  await recalculatePlans(supabase);
  return {};
}

/** The unanswered families whose seat alone would be enough for this one. */
export async function whoseSeatAction(entryId: string) {
  const supabase = await ownerClient();
  const year = await getEntryYear(supabase, id.parse(entryId));
  const inputs = await loadPlanInputs(supabase, year);
  return whoseSeat(entryId, inputs.enrolled, (enrolled) => planFrom({ ...inputs, enrolled }).plan);
}
