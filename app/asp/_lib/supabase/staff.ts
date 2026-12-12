import type { Db } from '@/asp/_lib/supabase/db';
import type { Insert, Update } from './types';

export async function getStaff(supabase: Db, filters?: { isActive?: boolean }) {
  let query = supabase.from('asp_staff').select('*').order('name');

  if (filters?.isActive !== undefined) {
    query = query.eq('is_active', filters.isActive);
  }

  const { data, error } = await query;
  if (error) {
    throw error;
  }
  return data;
}

export async function getStaffById(supabase: Db, id: string) {
  const { data, error } = await supabase.from('asp_staff').select('*').eq('id', id).single();

  if (error) {
    throw error;
  }
  return data;
}

export async function createStaffMember(supabase: Db, input: Insert<'asp_staff'>) {
  const { data, error } = await supabase.from('asp_staff').insert(input).select().single();
  if (error) {
    throw error;
  }
  return data;
}

export async function updateStaffMember(supabase: Db, id: string, input: Update<'asp_staff'>) {
  const { data, error } = await supabase
    .from('asp_staff')
    .update(input)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    throw error;
  }
  return data;
}

export async function deleteStaffMember(supabase: Db, id: string) {
  const { error } = await supabase.from('asp_staff').delete().eq('id', id);
  if (error) {
    throw error;
  }
}
