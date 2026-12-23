import type { Db } from '@/asp/_lib/supabase/db';
import type { Insert, Json, Row, Update } from './types';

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

/**
 * Adds a period. The database finds its school year, and fills in what is left out: the year's last
 * day, and the school and times the child already has.
 */
export async function createEnrollment(
  supabase: Db,
  input: Omit<Update<'asp_enrollments'>, 'end_date'> & { end_date?: string | null | undefined }
) {
  const { data, error } = await supabase
    .from('asp_enrollments')
    .insert(input as Insert<'asp_enrollments'>)
    .select()
    .single();
  if (error) {
    throw error;
  }
  return data;
}

/**
 * Changes a period. With a date, only from that day on: the period ends the day before and a new one
 * starts, so the days already gone keep how they were.
 */
export async function changeEnrollment(
  supabase: Db,
  id: string,
  { from, changes }: { from: string | null; changes: { [key: string]: Json | undefined } }
) {
  const { error } = await supabase.rpc('asp_change_enrollment', {
    p_id: id,
    p_from: from as string,
    p_changes: changes,
  });
  if (error) {
    throw error;
  }
}

/** Everyone with a seat in a school year, now or starting later in it, with their days and school. */
export async function getEnrolledChildren(supabase: Db, yearId: string) {
  const { data, error } = await supabase
    .from('asp_enrollments')
    .select(
      'id, student_id, status, start_date, end_date, contract_days, drop_off_days, school_id, dismissal_time, asp_students!inner(name, date_of_birth)'
    )
    .in('status', ['active', 'pending'])
    .eq('school_year_id', yearId)
    .eq('asp_students.drop_off_only', false);
  if (error) {
    throw error;
  }
  return data.map(({ asp_students: child, ...enrollment }) => ({ ...enrollment, ...child }));
}
