'use server';

import { revalidatePath } from 'next/cache';
import { AttendanceRuleError, changeAttendance } from '../_lib/routes/materialize-attendance';
import { clearOverrideSchema, manualOverrideSchema } from '../_lib/schemas/attendance';
import { getAuthorizedUser, requireOwner } from '../_lib/security/authorization';
import { createClient } from '../_lib/supabase/server';

async function ownerClient() {
  const supabase = await createClient();
  requireOwner(await getAuthorizedUser(supabase));
  return supabase;
}

export async function saveManualOverrideAction(
  form: Record<string, unknown>
): Promise<{ error?: string }> {
  const parsed = manualOverrideSchema.safeParse(form);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Invalid status' };
  }
  const { student_id, date, status, effective_dismissal_time } = parsed.data;
  const supabase = await ownerClient();
  try {
    await changeAttendance(supabase, {
      date,
      studentId: student_id,
      manual: { status, dismissalTime: effective_dismissal_time ?? null },
    });
  } catch (error) {
    if (error instanceof AttendanceRuleError) {
      return { error: error.message };
    }
    throw error;
  }
  revalidatePath('/asp', 'layout');
  return {};
}

/** Returns a child to the status calculated from the schedule and rules. */
export async function clearManualOverrideAction(
  form: Record<string, unknown>
): Promise<{ error?: string }> {
  const { student_id, date } = clearOverrideSchema.parse(form);
  await changeAttendance(await ownerClient(), { date, studentId: student_id, manual: null });
  revalidatePath('/asp', 'layout');
  return {};
}
