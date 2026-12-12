'use server';

import { revalidatePath } from 'next/cache';
import { createVehicleSchema, updateVehicleSchema } from '@/asp/_lib/schemas/vehicle';
import { createClient } from '@/asp/_lib/supabase/server';
import * as vehiclesDb from '@/asp/_lib/supabase/vehicles';

export async function createVehicleAction(formData: Record<string, unknown>) {
  const parsed = createVehicleSchema.safeParse(formData);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }

  const supabase = await createClient();
  const data = await vehiclesDb.createVehicle(supabase, parsed.data);

  revalidatePath('/asp/vehicles');
  return { data };
}

export async function updateVehicleAction(id: string, formData: Record<string, unknown>) {
  const parsed = updateVehicleSchema.safeParse(formData);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }

  const supabase = await createClient();
  let data: Awaited<ReturnType<typeof vehiclesDb.updateVehicle>>;
  try {
    data = await vehiclesDb.updateVehicle(supabase, id, parsed.data);
  } catch (error) {
    // The database refuses fewer seats than children already seated, and says which day.
    const { code, message } = error as { code?: string; message?: string };
    if (code === 'P0001' && message) {
      return { error: { _form: [message] } };
    }
    throw error;
  }

  revalidatePath('/asp', 'layout');
  return { data };
}

export async function deleteVehicleAction(id: string) {
  const supabase = await createClient();
  await vehiclesDb.deleteVehicle(supabase, id);

  revalidatePath('/asp/vehicles');
}
