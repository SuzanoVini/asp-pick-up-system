'use server';

import { editRoute } from '@/lib/routes/edit-route';
import { openPlan } from '@/lib/routes/open-plan';
import {
  type DismissChangesInput,
  dismissChangesSchema,
  type StartPlanInput,
  startPlanSchema,
} from '@/lib/schemas/route-management-schemas';
import { deletePlanChanges } from '@/lib/supabase/plan-changes';

export async function startPlan(input: StartPlanInput) {
  return editRoute(startPlanSchema, input, async (supabase, { date }) => {
    await openPlan(supabase, date, { start: true });
    return [];
  });
}

/** Clears the changes the owner has seen. */
export async function dismissChanges(input: DismissChangesInput) {
  return editRoute(dismissChangesSchema, input, async (supabase, { changeIds }) => {
    await deletePlanChanges(supabase, changeIds);
    return [];
  });
}
