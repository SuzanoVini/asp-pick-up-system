import type { Db } from '@/asp/_lib/supabase/db';
import type { Json, Row } from './types';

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

/** Saves a child's details. How they attend is saved for the year, and the next one when asked. */
export async function updateChild(
  supabase: Db,
  id: string,
  { yearId, student, alsoNext }: { yearId: string; student: object; alsoNext: boolean }
) {
  const { error } = await supabase.rpc('asp_update_child', {
    p_student_id: id,
    p_year_id: yearId,
    p_student: student as Json,
    p_also_next: alsoNext,
  });
  if (error) {
    throw error;
  }
}

/** A new day can change who is current without anything being saved. Run before a list by status. */
export async function refreshStatuses(supabase: Db) {
  const { error } = await supabase.rpc('asp_refresh_statuses');
  if (error) {
    throw error;
  }
}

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

/** Ids and names only, for pickers and lookups. */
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
