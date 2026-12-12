import type { Db } from '@/asp/_lib/supabase/db';
import type { Insert, Row, Update } from './types';

export async function getCalendarRules(
  supabase: Db,
  filters?: { isActive?: boolean; targetType?: Row<'asp_calendar_rules'>['target_type'] }
) {
  let query = supabase
    .from('asp_calendar_rules')
    .select('*')
    .order('start_date', { ascending: false });

  if (filters?.isActive !== undefined) {
    query = query.eq('is_active', filters.isActive);
  }
  if (filters?.targetType) {
    query = query.eq('target_type', filters.targetType);
  }

  const { data, error } = await query;
  if (error) {
    throw error;
  }
  return data;
}

export async function createCalendarRule(supabase: Db, input: Insert<'asp_calendar_rules'>) {
  const { data, error } = await supabase.from('asp_calendar_rules').insert(input).select().single();

  if (error) {
    throw error;
  }
  return data;
}

/** Several rules, all saved or none. Returns how many. */
export async function createCalendarRules(supabase: Db, rules: Insert<'asp_calendar_rules'>[]) {
  if (rules.length === 0) {
    return 0;
  }
  const { error } = await supabase.from('asp_calendar_rules').insert(rules);
  if (error) {
    throw error;
  }
  return rules.length;
}

/** One absence rule per child, saved together. */
export async function createAbsences(
  supabase: Db,
  studentIds: string[],
  days: { startDate: string; endDate: string }
) {
  const { data: students, error: lookup } = await supabase
    .from('asp_students')
    .select('id, name')
    .in('id', studentIds);
  if (lookup) {
    throw lookup;
  }
  const { error } = await supabase.from('asp_calendar_rules').insert(
    students.map((student) => ({
      rule_type: 'Student Temporary Absence' as const,
      target_type: 'student' as const,
      target_student_id: student.id,
      target_name: student.name,
      start_date: days.startDate,
      end_date: days.endDate,
      description: 'Marked absent from Kids & Schools',
    }))
  );
  if (error) {
    throw error;
  }
}

export async function updateCalendarRule(
  supabase: Db,
  id: string,
  input: Update<'asp_calendar_rules'>
) {
  const { data, error } = await supabase
    .from('asp_calendar_rules')
    .update(input)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    throw error;
  }
  return data;
}

export async function deleteCalendarRule(supabase: Db, id: string) {
  const { error } = await supabase.from('asp_calendar_rules').delete().eq('id', id);
  if (error) {
    throw error;
  }
}
