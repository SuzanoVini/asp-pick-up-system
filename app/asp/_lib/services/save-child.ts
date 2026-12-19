import { revalidatePath } from 'next/cache';
import type { z } from 'zod';
import { recalculatePlans } from '@/asp/_lib/routes/open-plan';
import { missingRequired, type waitlistChildSchema } from '@/asp/_lib/schemas/add-child';
import { getAuthorizedUser, requireOwner } from '@/asp/_lib/security/authorization';
import type { Db } from '@/asp/_lib/supabase/db';
import { createClient } from '@/asp/_lib/supabase/server';
import { getSystemSettings } from '@/asp/_lib/supabase/settings';

type Child = z.infer<typeof waitlistChildSchema>;
type Parts = { student: object; enrollment: object; parents: object[] };

// What the database functions raise for the owner to read.
const RAISED = 'P0001';

/**
 * Saves a new child however `save` does it (Add child, or enrolling from the waitlist), after the
 * same owner and required-field checks, then brings the day's routes up to date.
 */
export async function saveChild(
  child: Child,
  save: (supabase: Db, parts: Parts) => Promise<unknown>
) {
  const supabase = await createClient();
  requireOwner(await getAuthorizedUser(supabase));
  const { requiredChildFields } = await getSystemSettings(supabase);
  const missing = missingRequired(child, requiredChildFields);
  if (missing) {
    return { error: missing };
  }
  const { start_date, end_date, contract_days, drop_off_days, parents, ...student } = child;
  try {
    await save(supabase, {
      student,
      enrollment: { start_date, end_date, contract_days, drop_off_days },
      parents: parents.filter((parent) => parent.name),
    });
  } catch (error) {
    const raised = (error as { code?: string; message?: string }).code === RAISED;
    const message = raised ? (error as { message: string }).message : null;
    return { error: { _form: [message ?? 'Could not add the child. Please try again.'] } };
  }
  await recalculatePlans(supabase);
  revalidatePath('/asp', 'layout');
  return {};
}
