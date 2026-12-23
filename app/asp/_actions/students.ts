'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { recalculatePlans } from '@/asp/_lib/routes/open-plan';
import { type AddChildInput, addChildSchema } from '@/asp/_lib/schemas/add-child';
import { updateStudentSchema } from '@/asp/_lib/schemas/student';
import { getAuthorizedUser, requireOwner } from '@/asp/_lib/security/authorization';
import { saveChild } from '@/asp/_lib/services/save-child';
import { refusable } from '@/asp/_lib/supabase/errors';
import { createClient } from '@/asp/_lib/supabase/server';
import * as studentsDb from '@/asp/_lib/supabase/students';

const yearSchema = z.object({ yearId: z.guid(), alsoNext: z.boolean() });

/** Saves a child as they are in a school year, and in the next one too when asked. */
export async function updateStudentAction(
  id: string,
  formData: Record<string, unknown>,
  year: z.infer<typeof yearSchema>
) {
  const parsed = updateStudentSchema.safeParse(formData);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors as Record<string, string[] | undefined> };
  }

  const supabase = await createClient();
  const saved = await refusable(() =>
    studentsDb.updateChild(supabase, id, { ...yearSchema.parse(year), student: parsed.data })
  );
  if ('error' in saved) {
    return saved;
  }
  await recalculatePlans(supabase);
  revalidatePath('/asp', 'layout');
  return {};
}

/** A new child with their schedule and parents, saved together. */
export async function addChildAction(form: AddChildInput) {
  const parsed = addChildSchema.safeParse(form);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }
  return saveChild(parsed.data, (supabase, child) => studentsDb.addChild(supabase, child));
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
