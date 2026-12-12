import type { Db } from '@/asp/_lib/supabase/db';
import type { Insert, Row, Update } from './types';

export async function getWaitlist(
  supabase: Db,
  filters?: { status?: Row<'asp_waitlist'>['status'] }
) {
  let query = supabase
    .from('asp_waitlist')
    .select('*')
    .order('waitlisted_on', { ascending: false });

  if (filters?.status) {
    query = query.eq('status', filters.status);
  }

  const { data, error } = await query;
  if (error) {
    throw error;
  }
  return data;
}

export async function createWaitlistEntry(supabase: Db, input: Insert<'asp_waitlist'>) {
  const { data, error } = await supabase.from('asp_waitlist').insert(input).select().single();
  if (error) {
    throw error;
  }
  return data;
}

export async function updateWaitlistEntry(supabase: Db, id: string, input: Update<'asp_waitlist'>) {
  const { data, error } = await supabase
    .from('asp_waitlist')
    .update(input)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    throw error;
  }
  return data;
}

export async function deleteWaitlistEntry(supabase: Db, id: string) {
  const { error } = await supabase.from('asp_waitlist').delete().eq('id', id);
  if (error) {
    throw error;
  }
}
