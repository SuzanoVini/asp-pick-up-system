'use server';

import { revalidatePath } from 'next/cache';
import { recalculatePlans } from '@/asp/_lib/routes/open-plan';
import { createEnrollmentSchema, updateEnrollmentSchema } from '@/asp/_lib/schemas/enrollment';
import { loadYear } from '@/asp/_lib/services/school-year';
import * as enrollmentsDb from '@/asp/_lib/supabase/enrollments';
import { refusable, refusal, YEAR_IS_OVER } from '@/asp/_lib/supabase/errors';
import { createClient } from '@/asp/_lib/supabase/server';
import { yearOn } from '@/asp/_lib/utils/school-year';

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Saves, then brings the routes and the lists by status up to date. */
async function saveEnrollment(save: (supabase: Supabase) => Promise<unknown>) {
  const supabase = await createClient();
  const saved = await refusable(() => save(supabase));
  if ('error' in saved) {
    return saved;
  }
  await recalculatePlans(supabase);
  revalidatePath('/asp', 'layout');
  return {};
}

export async function createEnrollmentAction(formData: Record<string, unknown>) {
  const parsed = createEnrollmentSchema.safeParse(formData);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }
  return saveEnrollment(async (supabase) => {
    const { years, today } = await loadYear(supabase);
    const year = yearOn(years, parsed.data.start_date);
    // Kept as it was, even from a tab left open since then.
    if (year && year.ends_on < today) {
      throw refusal(YEAR_IS_OVER);
    }
    await enrollmentsDb.createEnrollment(supabase, parsed.data);
  });
}

/** Corrects a period, or (with change_from) changes it from that day on. */
export async function updateEnrollmentAction(id: string, formData: Record<string, unknown>) {
  const parsed = updateEnrollmentSchema.safeParse(formData);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }
  const { change_from: from = null, ...changes } = parsed.data;
  return saveEnrollment((supabase) =>
    enrollmentsDb.changeEnrollment(supabase, id, { from, changes })
  );
}
