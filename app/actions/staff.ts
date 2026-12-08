'use server';

import { revalidatePath } from 'next/cache';
import { createStaffSchema, updateStaffSchema } from '@/lib/schemas/staff';
import { createClient } from '@/lib/supabase/server';
import * as staffDb from '@/lib/supabase/staff';

export async function createStaffAction(formData: Record<string, unknown>) {
  const parsed = createStaffSchema.safeParse(formData);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }

  const supabase = await createClient();
  const data = await staffDb.createStaffMember(supabase, parsed.data);

  revalidatePath('/staff');
  return { data };
}

export async function updateStaffAction(id: string, formData: Record<string, unknown>) {
  const parsed = updateStaffSchema.safeParse(formData);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }

  const supabase = await createClient();
  const data = await staffDb.updateStaffMember(supabase, id, parsed.data);

  revalidatePath('/staff');
  return { data };
}

export async function deleteStaffAction(id: string) {
  const supabase = await createClient();
  await staffDb.deleteStaffMember(supabase, id);

  revalidatePath('/staff');
}
