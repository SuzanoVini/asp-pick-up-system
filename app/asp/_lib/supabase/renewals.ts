import type { Db } from '@/asp/_lib/supabase/db';
import type { Update } from './types';

/** Asks everyone enrolled to the end of the year before. Returns how many. */
export async function startYear(supabase: Db, yearId: string, replyBy: string) {
  const { data, error } = await supabase.rpc('asp_start_year', {
    p_year_id: yearId,
    p_reply_by: replyBy,
  });
  if (error) {
    throw error;
  }
  return data;
}

export async function undoStartYear(supabase: Db, yearId: string) {
  const { error } = await supabase.rpc('asp_undo_start_year', { p_year_id: yearId });
  if (error) {
    throw error;
  }
}

export async function answerRenewal(
  supabase: Db,
  id: string,
  { answer, reason }: { answer: string; reason: string | null }
) {
  const { error } = await supabase.rpc('asp_answer_renewal', {
    p_enrollment_id: id,
    p_answer: answer,
    p_reason: reason,
  });
  if (error) {
    throw error;
  }
}

/** Other days or another school. Returns the request left on the waitlist, if anything has to wait. */
export async function requestChange(
  supabase: Db,
  enrollmentId: string,
  change: {
    days: string[];
    school_id: string;
    notes?: string | null | undefined;
    coming: boolean;
  }
): Promise<string | null> {
  const { data, error } = await supabase.rpc('asp_request_change', {
    p_enrollment_id: enrollmentId,
    p_days: change.days,
    p_school_id: change.school_id,
    p_notes: change.notes ?? null,
    p_coming: change.coming,
  });
  if (error) {
    throw error;
  }
  return data;
}

/** Notes about asking and paperwork, on enrollments that aren't over. */
export async function noteOnEnrollments(
  supabase: Db,
  ids: string[],
  notes: Pick<Update<'asp_enrollments'>, 'asked_on' | 'reply_by' | 'paperwork_done_on'>,
  today: string
) {
  const { error } = await supabase
    .from('asp_enrollments')
    .update(notes)
    .in('id', ids)
    .gte('end_date', today);
  if (error) {
    throw error;
  }
}

/** Sets a child's last day and tells the gym app. True when the gym app knows the child. */
export async function leaveProgram(
  supabase: Db,
  studentId: string,
  leaving: { last_day: string; gym: string; next_year: boolean; reason?: string | null | undefined }
) {
  const { data, error } = await supabase.rpc('asp_leave', {
    p_student_id: studentId,
    p_last_day: leaving.last_day,
    p_gym: leaving.gym,
    p_next_year: leaving.next_year,
    p_reason: leaving.reason ?? null,
  });
  if (error) {
    throw error;
  }
  return data;
}

/** The child an enrollment is for. */
export async function getEnrolledStudent(supabase: Db, enrollmentId: string) {
  const { data, error } = await supabase
    .from('asp_enrollments')
    .select('asp_students!inner(id, name)')
    .eq('id', enrollmentId)
    .single();
  if (error) {
    throw error;
  }
  return data.asp_students;
}
