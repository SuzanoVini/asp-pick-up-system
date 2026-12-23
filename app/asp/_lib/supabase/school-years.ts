import type { Db } from '@/asp/_lib/supabase/db';
import type { Insert, Json, Row } from './types';

export type SchoolYear = Row<'asp_school_years'>;

/** Every school year, oldest first. */
export async function getSchoolYears(supabase: Db): Promise<SchoolYear[]> {
  const { data, error } = await supabase.from('asp_school_years').select('*').order('starts_on');
  if (error) {
    throw error;
  }
  return data;
}

/** Each school's own times, by year. */
export async function getYearSchools(supabase: Db) {
  const { data, error } = await supabase.from('asp_school_year_schools').select('*');
  if (error) {
    throw error;
  }
  return data;
}

export async function saveYearSchool(supabase: Db, input: Insert<'asp_school_year_schools'>) {
  const { error } = await supabase.from('asp_school_year_schools').upsert(input);
  if (error) {
    throw error;
  }
}

/** Saves a year. New dates move everyone who starts on its first day or stays to its last. */
export async function saveSchoolYear(supabase: Db, id: string, values: { [key: string]: Json }) {
  const { error } = await supabase.rpc('asp_save_year', { p_id: id, p_values: values });
  if (error) {
    throw error;
  }
}
