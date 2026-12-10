'use server';

import { revalidatePath } from 'next/cache';
import { recalculatePlans } from '@/lib/routes/open-plan';
import { type AbsenceInput, absenceSchema } from '@/lib/schemas/absence';
import { calendarRuleSchema } from '@/lib/schemas/calendar-rule';
import { getAuthorizedUser, requireOwner } from '@/lib/security/authorization';
import { previewRule } from '@/lib/services/attendance/previewRule';
import * as rulesDb from '@/lib/supabase/calendar-rules';
import { createClient } from '@/lib/supabase/server';

export async function createCalendarRuleAction(formData: Record<string, unknown>) {
  const parsed = calendarRuleSchema.safeParse(formData);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }

  const supabase = await createClient();
  try {
    const data = await rulesDb.createCalendarRule(supabase, parsed.data);
    await recalculatePlans(supabase);
    revalidatePath('/calendar-rules');
    revalidatePath('/kids-and-schools');
    return { data };
  } catch {
    return { error: { _form: ['Could not create calendar rule. Please try again.'] } };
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
    revalidatePath('/calendar-rules');
    revalidatePath('/kids-and-schools');
    return { data };
  } catch {
    return { error: { _form: ['Could not update calendar rule. Please try again.'] } };
  }
}

export async function toggleRuleActiveAction(id: string, isActive: boolean) {
  const supabase = await createClient();
  const data = await rulesDb.updateCalendarRule(supabase, id, { is_active: isActive });
  await recalculatePlans(supabase);

  revalidatePath('/calendar-rules');
  revalidatePath('/kids-and-schools');
  return { data };
}

export async function deleteCalendarRuleAction(id: string) {
  const supabase = await createClient();
  await rulesDb.deleteCalendarRule(supabase, id);
  await recalculatePlans(supabase);

  revalidatePath('/calendar-rules');
  revalidatePath('/kids-and-schools');
}

/** Who a rule would affect, before it is saved. */
export async function previewCalendarRuleAction(
  id: string | undefined,
  formData: Record<string, unknown>
) {
  const parsed = calendarRuleSchema.safeParse(formData);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }
  return { affected: await previewRule(await createClient(), parsed.data, id) };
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
  revalidatePath('/', 'layout');
  return {};
}
