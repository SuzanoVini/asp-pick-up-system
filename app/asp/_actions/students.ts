'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { recalculatePlans } from '@/asp/_lib/routes/open-plan';
import { type AddChildInput, addChildSchema, missingRequired } from '@/asp/_lib/schemas/add-child';
import { createStudentSchema, updateStudentSchema } from '@/asp/_lib/schemas/student';
import { getAuthorizedUser, requireOwner } from '@/asp/_lib/security/authorization';
import { createClient } from '@/asp/_lib/supabase/server';
import { getSystemSettings } from '@/asp/_lib/supabase/settings';
import * as studentsDb from '@/asp/_lib/supabase/students';

export async function createStudentAction(formData: Record<string, unknown>) {
  const parsed = createStudentSchema.safeParse(formData);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }

  const supabase = await createClient();
  const data = await studentsDb.createStudent(supabase, parsed.data);
  await recalculatePlans(supabase);

  revalidatePath('/asp/students');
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

  revalidatePath('/asp/students');
  revalidatePath(`/asp/students/${id}`);
  return { data };
}

/** A new child with their schedule and parents, saved together. */
export async function addChildAction(form: AddChildInput) {
  const parsed = addChildSchema.safeParse(form);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }
  const supabase = await createClient();
  requireOwner(await getAuthorizedUser(supabase));
  const { requiredChildFields } = await getSystemSettings(supabase);
  const missing = missingRequired(parsed.data, requiredChildFields);
  if (missing) {
    return { error: missing };
  }
  const { start_date, end_date, contract_days, drop_off_days, parents, ...student } = parsed.data;
  try {
    await studentsDb.addChild(supabase, {
      student,
      enrollment: { start_date, end_date, contract_days, drop_off_days },
      parents: parents.filter((parent) => parent.name),
    });
  } catch {
    return { error: { _form: ['Could not add the child. Please try again.'] } };
  }
  await recalculatePlans(supabase);
  revalidatePath('/asp', 'layout');
  return {};
}

/** Deletes a child and everything about them. The screen asks for DELETE to be typed first. */
export async function deleteStudentAction(id: string) {
  if (!z.guid().safeParse(id).success) {
    return { error: 'That is not a valid child.' };
  }
  const supabase = await createClient();
  requireOwner(await getAuthorizedUser(supabase));
  const { error } = await supabase.rpc('asp_delete_student', { p_student_id: id });
  if (error) {
    return {
      error: error.code === 'P0001' ? error.message : 'Could not delete. Please try again.',
    };
  }
  revalidatePath('/asp', 'layout');
  return {};
}
