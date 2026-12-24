'use server';

import { revalidatePath } from 'next/cache';
import { recalculatePlans } from '@/asp/_lib/routes/open-plan';
import { type AbsenceInput, absenceSchema } from '@/asp/_lib/schemas/absence';
import { alsoForSchema, calendarRuleSchema, ruleCopies } from '@/asp/_lib/schemas/calendar-rule';
import { getAuthorizedUser, requireOwner } from '@/asp/_lib/security/authorization';
import { previewRule } from '@/asp/_lib/services/attendance/previewRule';
import * as rulesDb from '@/asp/_lib/supabase/calendar-rules';
import { ownerMessage, refusable } from '@/asp/_lib/supabase/errors';
import { createClient } from '@/asp/_lib/supabase/server';

const notSaved = (error: unknown, otherwise: string) => ({
  error: { _form: [ownerMessage(error) ?? otherwise] },
});

/**
 * One rule, plus the same rule for more schools or children (siblings, say): all saved together or
 * none. The copies are built here from their ids, never taken from the form.
 */
export async function createCalendarRuleAction(
  formData: Record<string, unknown>,
  alsoFor: unknown = []
) {
  const parsed = calendarRuleSchema.safeParse(formData);
  const others = alsoForSchema.safeParse(alsoFor);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }
  if (!others.success) {
    return { error: { _form: ['Choose the schools or children again.'] } };
  }

  const supabase = await createClient();
  try {
    const { target_type: targetType } = parsed.data;
    const table = targetType === 'school' ? 'asp_schools' : 'asp_students';
    const ids = targetType === 'all' ? [] : others.data;
    const named = await rulesDb.getTargetNames(supabase, table, ids);
    if (named.length < new Set(ids).size) {
      return { error: { _form: ['One of the schools or children chosen no longer exists.'] } };
    }
    // One insert, so the copies are saved together or not at all.
    const data = await rulesDb.createCalendarRules(supabase, [
      parsed.data,
      ...ruleCopies(parsed.data, named),
    ]);
    await recalculatePlans(supabase);
    revalidatePath('/asp/calendar-rules');
    revalidatePath('/asp/kids-and-schools');
    return { data };
  } catch (error) {
    return notSaved(error, 'Could not create calendar rule. Please try again.');
  }
}

export async function updateCalendarRuleAction(id: string, formData: Record<string, unknown>) {
  const parsed = calendarRuleSchema.safeParse(formData);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }

  const supabase = await createClient();
  try {
    const data = await rulesDb.updateCalendarRule(supabase, id, parsed.data);
    await recalculatePlans(supabase);
    revalidatePath('/asp/calendar-rules');
    revalidatePath('/asp/kids-and-schools');
    return { data };
  } catch (error) {
    return notSaved(error, 'Could not update calendar rule. Please try again.');
  }
}

export async function toggleRuleActiveAction(id: string, isActive: boolean) {
  const supabase = await createClient();
  const saved = await refusable(() =>
    rulesDb.updateCalendarRule(supabase, id, { is_active: isActive })
  );
  await recalculatePlans(supabase);

  revalidatePath('/asp/calendar-rules');
  revalidatePath('/asp/kids-and-schools');
  return saved;
}

export async function deleteCalendarRuleAction(id: string) {
  const supabase = await createClient();
  await rulesDb.deleteCalendarRule(supabase, id);
  await recalculatePlans(supabase);

  revalidatePath('/asp/calendar-rules');
  revalidatePath('/asp/kids-and-schools');
}

/** Who a rule would affect, before it is saved. */
export async function previewCalendarRuleAction(
  id: string | undefined,
  formData: Record<string, unknown>,
  alsoFor: unknown = []
) {
  const parsed = calendarRuleSchema.safeParse(formData);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }
  const others = alsoForSchema.safeParse(alsoFor).data ?? [];
  return { affected: await previewRule(await createClient(), parsed.data, id, others) };
}

/** Marks children absent from one day to another, as one rule each. */
export async function markAbsentAction(input: AbsenceInput) {
  const parsed = absenceSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'That is not a valid absence' };
  }
  const supabase = await createClient();
  requireOwner(await getAuthorizedUser(supabase));
  const { studentIds, startDate, endDate } = parsed.data;
  try {
    await rulesDb.createAbsences(supabase, studentIds, { startDate, endDate });
  } catch {
    return { error: 'Could not mark the absence. Please try again.' };
  }
  await recalculatePlans(supabase);
  revalidatePath('/asp', 'layout');
  return {};
}
