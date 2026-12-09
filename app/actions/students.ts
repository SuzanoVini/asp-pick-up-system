'use server';

import { revalidatePath } from 'next/cache';
import { recalculatePlans } from '@/lib/routes/open-plan';
import { createStudentSchema, updateStudentSchema } from '@/lib/schemas/student';
import { createClient } from '@/lib/supabase/server';
import * as studentsDb from '@/lib/supabase/students';

export async function createStudentAction(formData: Record<string, unknown>) {
  const parsed = createStudentSchema.safeParse(formData);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }

  const supabase = await createClient();
  const data = await studentsDb.createStudent(supabase, parsed.data);
  await recalculatePlans(supabase);

  revalidatePath('/students');
  return { data };
}

export async function updateStudentAction(id: string, formData: Record<string, unknown>) {
  const parsed = updateStudentSchema.safeParse(formData);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }

  const supabase = await createClient();
  const data = await studentsDb.updateStudent(supabase, id, parsed.data);
  await recalculatePlans(supabase);

  revalidatePath('/students');
  revalidatePath(`/students/${id}`);
  return { data };
}
