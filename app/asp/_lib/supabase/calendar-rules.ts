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

/** These schools' or children's names, for those that exist. */
export async function getTargetNames(
  supabase: Db,
  table: 'asp_schools' | 'asp_students',
  ids: readonly string[]
) {
  if (ids.length === 0) {
    return [];
  }
  const { data, error } = await supabase.from(table).select('id, name').in('id', ids);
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
/** Absence rules for the children, with any status set by hand on those days undone, in one go. */
export async function createAbsences(
  supabase: Db,
  studentIds: string[],
  days: { startDate: string; endDate: string }
) {
  const { error } = await supabase.rpc('asp_mark_absent', {
    p_student_ids: studentIds,
    p_start_date: days.startDate,
    p_end_date: days.endDate,
  });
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
