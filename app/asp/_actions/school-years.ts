'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { recalculatePlans } from '@/asp/_lib/routes/open-plan';
import { isoDateSchema } from '@/asp/_lib/schemas/route-management-schemas';
import { getAuthorizedUser, requireOwner } from '@/asp/_lib/security/authorization';
import { refusable } from '@/asp/_lib/supabase/errors';
import { saveSchoolYear } from '@/asp/_lib/supabase/school-years';
import { createClient } from '@/asp/_lib/supabase/server';

const datesSchema = z
  .object({ starts_on: isoDateSchema, ends_on: isoDateSchema })
  .refine((dates) => dates.ends_on > dates.starts_on, {
    message: 'The last day must be after the first',
    path: ['ends_on'],
  });

/** Saves a year's first and last day as confirmed. Who starts or ends on the old ones moves along. */
export async function saveYearDatesAction(id: string, form: Record<string, unknown>) {
  const parsed = datesSchema.safeParse(form);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Check the dates' };
  }
  const supabase = await createClient();
  requireOwner(await getAuthorizedUser(supabase));
  const saved = await refusable(() =>
    saveSchoolYear(supabase, z.guid().parse(id), { ...parsed.data, dates_confirmed: true })
  );
  if ('error' in saved) {
    return { error: saved.error._form?.[0] ?? 'Could not save' };
  }
  await recalculatePlans(supabase);
  revalidatePath('/asp', 'layout');
  return {};
}
