'use server';

import { revalidatePath } from 'next/cache';
import { materializeAttendanceForDate } from '../lib/routes/materialize-attendance';
import { clearOverrideSchema, manualOverrideSchema } from '../lib/schemas/attendance';
import { getAuthorizedUser, requireOwner } from '../lib/security/authorization';
import type { Db } from '../lib/supabase/db';
import { createClient } from '../lib/supabase/server';

async function ownerClient() {
  const supabase = await createClient();
  requireOwner(await getAuthorizedUser(supabase));
  return supabase;
}

/** Recalculates the day, so times and seats follow the change. */
async function finish(supabase: Db, date: string) {
  await materializeAttendanceForDate(supabase, date);
  revalidatePath('/', 'layout');
  return {};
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
  const { error } = await supabase.rpc('save_attendance_override_and_sync_plan', {
    p_student_id: student_id,
    p_date: date,
    p_status: status,
    p_effective_dismissal_time: effective_dismissal_time ?? null,
  });
  if (error) {
    throw error;
  }
  return finish(supabase, date);
}

/** Returns a child to the status calculated from the schedule and rules. */
export async function clearManualOverrideAction(
  form: Record<string, unknown>
): Promise<{ error?: string }> {
  const { student_id, date } = clearOverrideSchema.parse(form);
  const supabase = await ownerClient();
  const { error } = await supabase.rpc('asp_clear_attendance_override', {
    p_student_id: student_id,
    p_date: date,
  });
  if (error) {
    throw error;
  }
  return finish(supabase, date);
}
