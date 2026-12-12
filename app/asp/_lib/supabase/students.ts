import type { Db } from '@/asp/_lib/supabase/db';
import type { Insert, Json, Row, Update } from './types';

export async function getStudents(
  supabase: Db,
  filters?: { status?: Row<'asp_students'>['status']; schoolId?: string }
) {
  let query = supabase.from('asp_students').select('*, asp_schools(name)').order('name');

  if (filters?.status) {
    query = query.eq('status', filters.status);
  }
  if (filters?.schoolId) {
    query = query.eq('school_id', filters.schoolId);
  }

  const { data, error } = await query;
  if (error) {
    throw error;
  }
  return data;
}

export async function getFormerStudents(supabase: Db) {
  return getStudents(supabase, { status: 'former' });
}

export async function createStudent(supabase: Db, input: Insert<'asp_students'>) {
  const { data, error } = await supabase.from('asp_students').insert(input).select().single();
  if (error) {
    throw error;
  }
  return data;
}

export async function updateStudent(supabase: Db, id: string, input: Update<'asp_students'>) {
  const { data, error } = await supabase
    .from('asp_students')
    .update(input)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    throw error;
  }
  return data;
}

/** Ids and names only, for pickers and lookups. */
/** Children among these without a birth date. */
export async function getMissingBirthDates(supabase: Db, ids: string[]) {
  const { data, error } = await supabase
    .from('asp_students')
    .select('name')
    .in('id', ids)
    .is('date_of_birth', null)
    .order('name');
  if (error) {
    throw error;
  }
  return data.map((student) => student.name);
}

/** Saves a child, their schedule and their parents in one transaction. */
export async function addChild(
  supabase: Db,
  child: { student: object; enrollment: object; parents: object[] }
) {
  const { data, error } = await supabase.rpc('asp_add_child', {
    p_student: child.student as Json,
    p_enrollment: child.enrollment as Json,
    p_guardians: child.parents as Json,
  });
  if (error) {
    throw error;
  }
  return data;
}

export async function getStudentNames(supabase: Db, status?: 'active') {
  let query = supabase.from('asp_students').select('id, name').order('name');
  if (status) {
    query = query.eq('status', status);
  }
  const { data, error } = await query;
  if (error) {
    throw error;
  }
  return data;
}
