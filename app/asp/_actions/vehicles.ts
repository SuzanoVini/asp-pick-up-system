'use server';

import { revalidatePath } from 'next/cache';
import { createVehicleSchema, updateVehicleSchema } from '@/asp/_lib/schemas/vehicle';
import { refusable } from '@/asp/_lib/supabase/errors';
import { createClient } from '@/asp/_lib/supabase/server';
import * as vehiclesDb from '@/asp/_lib/supabase/vehicles';

export async function createVehicleAction(formData: Record<string, unknown>) {
  const parsed = createVehicleSchema.safeParse(formData);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }

  const supabase = await createClient();
  const saved = await refusable(() => vehiclesDb.createVehicle(supabase, parsed.data));
  revalidatePath('/asp/vehicles');
  return saved;
}

export async function updateVehicleAction(id: string, formData: Record<string, unknown>) {
  const parsed = updateVehicleSchema.safeParse(formData);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }

  const supabase = await createClient();
  // Also refused: fewer seats than children already seated, with the day.
  const saved = await refusable(() => vehiclesDb.updateVehicle(supabase, id, parsed.data));
  revalidatePath('/asp', 'layout');
  return saved;
}

export async function deleteVehicleAction(id: string) {
  const supabase = await createClient();
  await vehiclesDb.deleteVehicle(supabase, id);

  revalidatePath('/asp/vehicles');
}
