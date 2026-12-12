import type { Db } from '@/asp/_lib/supabase/db';
import type { Insert, Update } from './types';

export async function createGuardian(supabase: Db, input: Insert<'asp_guardians'>) {
  const { data, error } = await supabase.from('asp_guardians').insert(input).select().single();
  if (error) {
    throw error;
  }
  return data;
}

export async function updateGuardian(supabase: Db, id: string, input: Update<'asp_guardians'>) {
  const { data, error } = await supabase
    .from('asp_guardians')
    .update(input)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    throw error;
  }
  return data;
}

export async function deleteGuardian(supabase: Db, id: string) {
  const { error } = await supabase.from('asp_guardians').delete().eq('id', id);
  if (error) {
    throw error;
  }
}

export async function getGuardiansByName(supabase: Db) {
  const { data, error } = await supabase.from('asp_guardians').select('*').order('name');
  if (error) {
    throw error;
  }
  return data;
}
