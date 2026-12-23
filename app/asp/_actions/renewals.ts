'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { recalculatePlans } from '@/asp/_lib/routes/open-plan';
import { isoDateSchema } from '@/asp/_lib/schemas/route-management-schemas';
import { getAuthorizedUser, requireOwner } from '@/asp/_lib/security/authorization';
import * as rulesDb from '@/asp/_lib/supabase/calendar-rules';
import type { Db } from '@/asp/_lib/supabase/db';
import { refusable } from '@/asp/_lib/supabase/errors';
import * as renewalsDb from '@/asp/_lib/supabase/renewals';
import { createClient } from '@/asp/_lib/supabase/server';
import { getSystemSettings } from '@/asp/_lib/supabase/settings';
import { todayInTimeZone } from '@/asp/_lib/utils/dates';
import { WEEKDAYS } from '@/asp/_lib/utils/weekdays';

const id = z.guid();

/** Saves for an owner. A refusal comes back as one sentence for the screen. */
async function save<T>(run: (supabase: Db) => Promise<T>): Promise<{ data?: T; error?: string }> {
  const supabase = await createClient();
  requireOwner(await getAuthorizedUser(supabase));
  const saved = await refusable(() => run(supabase));
  if ('error' in saved) {
    return { error: saved.error?._form?.[0] ?? 'Could not save' };
  }
  await recalculatePlans(supabase);
  revalidatePath('/asp', 'layout');
  return { data: saved.data };
}

const todayIn = async (supabase: Db) =>
  todayInTimeZone((await getSystemSettings(supabase)).timezone);

export async function startYearAction(yearId: string, replyBy: string) {
  const date = isoDateSchema.safeParse(replyBy);
  if (!date.success) {
    return { error: 'Choose the day families must answer by' };
  }
  return save((supabase) => renewalsDb.startYear(supabase, id.parse(yearId), date.data));
}

export async function undoStartYearAction(yearId: string) {
  return save((supabase) => renewalsDb.undoStartYear(supabase, id.parse(yearId)));
}

const answerSchema = z.object({
  answer: z.enum(['coming', 'waiting', 'not_coming']),
  reason: z.enum(['not_returning', 'no_reply', 'mistake']).nullable(),
});

export async function answerRenewalAction(
  enrollmentId: string,
  form: z.input<typeof answerSchema>
) {
  const parsed = answerSchema.parse(form);
  return save((supabase) => renewalsDb.answerRenewal(supabase, id.parse(enrollmentId), parsed));
}

const changeSchema = z.object({
  days: z.array(z.enum(WEEKDAYS)).min(1, 'Choose at least one day'),
  school_id: z.guid('Choose a school'),
  notes: z.string().max(1000).optional(),
});

/**
 * What an enrolled family asks for. Fewer days apply at once; the rest waits on that year's list
 * while the seat they have is held. `coming` records their yes for next year too.
 */
export async function requestChangeAction(
  enrollmentId: string,
  form: z.input<typeof changeSchema>,
  coming: boolean
) {
  const parsed = changeSchema.safeParse(form);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Check the days' };
  }
  return save((supabase) =>
    renewalsDb.requestChange(supabase, id.parse(enrollmentId), { ...parsed.data, coming })
  );
}

const ids = z.array(id).min(1).max(1000);

export async function markAskedAction(enrollmentIds: string[]) {
  return save(async (supabase) => {
    const today = await todayIn(supabase);
    await renewalsDb.noteOnEnrollments(
      supabase,
      ids.parse(enrollmentIds),
      { asked_on: today },
      today
    );
  });
}

export async function setReplyByAction(enrollmentId: string, replyBy: string) {
  const date = isoDateSchema.safeParse(replyBy);
  if (!date.success) {
    return { error: 'That is not a date' };
  }
  return save(async (supabase) =>
    renewalsDb.noteOnEnrollments(
      supabase,
      [id.parse(enrollmentId)],
      { reply_by: date.data },
      await todayIn(supabase)
    )
  );
}

export async function setPaperworkAction(enrollmentId: string, done: boolean) {
  return save(async (supabase) => {
    const today = await todayIn(supabase);
    await renewalsDb.noteOnEnrollments(
      supabase,
      [id.parse(enrollmentId)],
      { paperwork_done_on: done ? today : null },
      today
    );
  });
}

/** Switches on a schedule copied from the year before, or drops it. */
export async function confirmScheduleAction(ruleId: string, keep: boolean) {
  return save(async (supabase) => {
    if (keep) {
      const on = { is_active: true, to_confirm: false };
      await rulesDb.updateCalendarRule(supabase, id.parse(ruleId), on);
    } else {
      await rulesDb.deleteCalendarRule(supabase, id.parse(ruleId));
    }
  });
}

const leavingSchema = z.object({
  last_day: isoDateSchema,
  gym: z.enum(['asp_ended', 'left']),
  next_year: z.boolean(),
  reason: z.string().max(500).optional(),
});

/** A child leaves: their last day here, and the record in the gym app. */
export async function leaveProgramAction(studentId: string, form: z.input<typeof leavingSchema>) {
  const parsed = leavingSchema.safeParse(form);
  if (!parsed.success) {
    return { error: 'Choose the last day' };
  }
  return save((supabase) => renewalsDb.leaveProgram(supabase, id.parse(studentId), parsed.data));
}
