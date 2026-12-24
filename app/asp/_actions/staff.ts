'use server';

import { revalidatePath } from 'next/cache';
import { createStaffSchema, updateStaffSchema } from '@/asp/_lib/schemas/staff';
import { refusable } from '@/asp/_lib/supabase/errors';
import { createClient } from '@/asp/_lib/supabase/server';
import * as staffDb from '@/asp/_lib/supabase/staff';

export async function createStaffAction(formData: Record<string, unknown>) {
  const parsed = createStaffSchema.safeParse(formData);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }

  const supabase = await createClient();
  const saved = await refusable(() => staffDb.createStaffMember(supabase, parsed.data));
  revalidatePath('/asp/staff');
  return saved;
}

export async function updateStaffAction(id: string, formData: Record<string, unknown>) {
  const parsed = updateStaffSchema.safeParse(formData);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }

  const supabase = await createClient();
  const saved = await refusable(() => staffDb.updateStaffMember(supabase, id, parsed.data));
  revalidatePath('/asp/staff');
  return saved;
}

export async function deleteStaffAction(id: string) {
  const supabase = await createClient();
  await staffDb.deleteStaffMember(supabase, id);

  revalidatePath('/asp/staff');
}
