import type { Db } from '@/asp/_lib/supabase/db';
import type { Insert, Row, Update } from './types';

export async function getSchools(
  supabase: Db,
  filters?: { status?: Row<'asp_schools'>['status'] }
) {
  let query = supabase.from('asp_schools').select('*').order('name');

  if (filters?.status) {
    query = query.eq('status', filters.status);
  }

  const { data, error } = await query;
  if (error) {
    throw error;
  }
  return data;
}

export async function createSchool(supabase: Db, input: Insert<'asp_schools'>) {
  const { data, error } = await supabase.from('asp_schools').insert(input).select().single();
  if (error) {
    throw error;
  }
  return data;
}

export async function updateSchool(supabase: Db, id: string, input: Update<'asp_schools'>) {
  const { data, error } = await supabase
    .from('asp_schools')
    .update(input)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    throw error;
  }
  return data;
}

export async function deleteSchool(supabase: Db, id: string) {
  const { error } = await supabase.from('asp_schools').delete().eq('id', id);
  if (error) {
    throw error;
  }
}

/** Ids and names only, for pickers and lookups. */
export async function getSchoolNames(supabase: Db, status?: 'active') {
  let query = supabase.from('asp_schools').select('id, name').order('name');
  if (status) {
    query = query.eq('status', status);
  }
  const { data, error } = await query;
  if (error) {
    throw error;
  }
  return data;
}

export async function getSchoolCoordinates(supabase: Db, ids: string[]) {
  const { data, error } = await supabase.from('asp_schools').select('id, lat, lng').in('id', ids);
  if (error) {
    throw error;
  }
  return data;
}

/** A school's saved address and where it is on the map. */
export async function getSchoolPlace(supabase: Db, id: string) {
  const { data, error } = await supabase
    .from('asp_schools')
    .select('address, lat, lng')
    .eq('id', id)
    .single();
  if (error) {
    throw error;
  }
  return data;
}
