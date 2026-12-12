'use server';

import { editRoute } from '@/asp/_lib/routes/edit-route';
import { openPlan } from '@/asp/_lib/routes/open-plan';
import {
  type DismissChangesInput,
  dismissChangesSchema,
  type StartPlanInput,
  startPlanSchema,
} from '@/asp/_lib/schemas/route-management-schemas';
import { deletePlanChanges } from '@/asp/_lib/supabase/plan-changes';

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
