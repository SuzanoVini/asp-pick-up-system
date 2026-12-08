import type { Db } from '@/lib/supabase/db';
import type { Insert, Update } from './types';

export async function getVehicles(supabase: Db, filters?: { isActive?: boolean }) {
  let query = supabase.from('asp_vehicles').select('*').order('name');

  if (filters?.isActive !== undefined) {
    query = query.eq('is_active', filters.isActive);
  }

  const { data, error } = await query;
  if (error) {
    throw error;
  }
  return data;
}

export async function getActiveVehicles(supabase: Db) {
  return getVehicles(supabase, { isActive: true });
}

export async function getVehicleById(supabase: Db, id: string) {
  const { data, error } = await supabase.from('asp_vehicles').select('*').eq('id', id).single();

  if (error) {
    throw error;
  }
  return data;
}

export async function createVehicle(supabase: Db, input: Insert<'asp_vehicles'>) {
  const { data, error } = await supabase.from('asp_vehicles').insert(input).select().single();
  if (error) {
    throw error;
  }
  return data;
}

export async function updateVehicle(supabase: Db, id: string, input: Update<'asp_vehicles'>) {
  const { data, error } = await supabase
    .from('asp_vehicles')
    .update(input)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    throw error;
  }
  return data;
}

export async function deleteVehicle(supabase: Db, id: string) {
  const { error } = await supabase.from('asp_vehicles').delete().eq('id', id);
  if (error) {
    throw error;
  }
}
