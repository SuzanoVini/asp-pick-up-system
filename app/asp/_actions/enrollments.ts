'use server';

import { revalidatePath } from 'next/cache';
import { recalculatePlans } from '@/asp/_lib/routes/open-plan';
import { createEnrollmentSchema, updateEnrollmentSchema } from '@/asp/_lib/schemas/enrollment';
import * as enrollmentsDb from '@/asp/_lib/supabase/enrollments';
import { createClient } from '@/asp/_lib/supabase/server';

export async function createEnrollmentAction(formData: Record<string, unknown>) {
  const parsed = createEnrollmentSchema.safeParse(formData);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }

  const supabase = await createClient();
  // The database moves the child between current and former as enrollments change.
  const data = await enrollmentsDb.createEnrollment(supabase, parsed.data);

  await recalculatePlans(supabase);
  revalidatePath('/asp/enrollments');
  revalidatePath('/asp/students');
  revalidatePath('/asp/former-students');
  return { data };
}

export async function updateEnrollmentAction(id: string, formData: Record<string, unknown>) {
  const parsed = updateEnrollmentSchema.safeParse(formData);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }

  const supabase = await createClient();
  const data = await enrollmentsDb.updateEnrollment(supabase, id, parsed.data);

  await recalculatePlans(supabase);
  revalidatePath('/asp/enrollments');
  revalidatePath('/asp/students');
  revalidatePath('/asp/former-students');
  return { data };
}

export async function cancelEnrollmentAction(id: string) {
  const supabase = await createClient();
  await enrollmentsDb.updateEnrollment(supabase, id, { status: 'cancelled' });

  await recalculatePlans(supabase);
  revalidatePath('/asp/enrollments');
  revalidatePath('/asp/students');
  revalidatePath('/asp/former-students');
  return { success: true };
}

export async function activateEnrollmentAction(id: string) {
  const supabase = await createClient();
  await enrollmentsDb.updateEnrollment(supabase, id, { status: 'active' });

  await recalculatePlans(supabase);
  revalidatePath('/asp/enrollments');
  revalidatePath('/asp/students');
  revalidatePath('/asp/former-students');
  return { success: true };
}
