import type { Db } from '@/lib/supabase/db';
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
