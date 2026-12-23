import type { Db } from '@/asp/_lib/supabase/db';
import type { Insert, Row, Update } from './types';

export async function getEnrollments(
  supabase: Db,
  filters?: { studentId?: string; status?: Row<'asp_enrollments'>['status'] }
) {
  let query = supabase
    .from('asp_enrollments')
    .select('*, asp_students(name)')
    .order('start_date', { ascending: false });

  if (filters?.studentId) {
    query = query.eq('student_id', filters.studentId);
  }
  if (filters?.status) {
    query = query.eq('status', filters.status);
  }

  const { data, error } = await query;
  if (error) {
    throw error;
  }
  return data;
}

export async function getEnrollmentById(supabase: Db, id: string) {
  const { data, error } = await supabase
    .from('asp_enrollments')
    .select('*, asp_students(name)')
    .eq('id', id)
    .single();

  if (error) {
    throw error;
  }
  return data;
}

export async function createEnrollment(supabase: Db, input: Insert<'asp_enrollments'>) {
  const { data, error } = await supabase.from('asp_enrollments').insert(input).select().single();

  if (error) {
    throw error;
  }
  return data;
}

export async function updateEnrollment(supabase: Db, id: string, input: Update<'asp_enrollments'>) {
  const { data, error } = await supabase
    .from('asp_enrollments')
    .update(input)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    throw error;
  }
  return data;
}

export async function countActiveEnrollments(supabase: Db, studentId: string) {
  const { count, error } = await supabase
    .from('asp_enrollments')
    .select('*', { count: 'exact', head: true })
    .eq('student_id', studentId)
    .eq('status', 'active');

  if (error) {
    throw error;
  }
  return count ?? 0;
}

/** Everyone enrolled for pickup, now or starting soon, with their weekdays and school. */
export async function getEnrolledChildren(supabase: Db) {
  const { data, error } = await supabase
    .from('asp_enrollments')
    .select(
      'student_id, end_date, contract_days, drop_off_days, asp_students!inner(school_id, status, date_of_birth, dismissal_time)'
    )
    .in('status', ['active', 'pending'])
    .in('asp_students.status', ['active', 'pending'])
    .eq('asp_students.drop_off_only', false);
  if (error) {
    throw error;
  }
  return data.map(({ asp_students: child, ...enrollment }) => ({
    ...enrollment,
    school_id: child.school_id,
    date_of_birth: child.date_of_birth,
    dismissal_time: child.dismissal_time,
  }));
}
