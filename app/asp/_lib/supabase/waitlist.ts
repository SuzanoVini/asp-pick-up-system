import { logger } from '@/asp/_lib/logger';
import type { Db } from '@/asp/_lib/supabase/db';
import type { Insert, Json, Update } from './types';

export async function getWaitlist(supabase: Db) {
  const { data, error } = await supabase
    .from('asp_waitlist')
    .select('*')
    .order('waitlisted_on', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) {
    throw error;
  }
  return data;
}

/** Adds a family to one year's list, or to several at once, all or none. */
export async function createWaitlistEntries(supabase: Db, entries: Insert<'asp_waitlist'>[]) {
  const { error } = await supabase.from('asp_waitlist').insert(entries);
  if (error) {
    throw error;
  }
}

/** The school year an entry is for, by the year it starts in, as pages take it. */
export async function getEntryYear(supabase: Db, id: string) {
  const { data, error } = await supabase
    .from('asp_waitlist')
    .select('asp_school_years!inner(starts_on)')
    .eq('id', id)
    .maybeSingle();
  if (error) {
    throw error;
  }
  return data?.asp_school_years.starts_on.slice(0, 4);
}

/** What a year's seats rest on right now: read before working out who fits. */
export async function getSeatsStamp(supabase: Db, yearId: string) {
  const { data, error } = await supabase.rpc('asp_seats_stamp', { p_year_id: yearId });
  if (error) {
    throw error;
  }
  return data;
}

/** Offers a place. False when a seat was given, taken or freed since the stamp was read. */
export async function offerPlace(
  supabase: Db,
  id: string,
  offer: { days: string[]; replyBy: string; stamp: string; place: number | undefined }
) {
  const { data, error } = await supabase.rpc('asp_offer_place', {
    p_id: id,
    p_days: offer.days,
    p_reply_by: offer.replyBy,
    p_stamp: offer.stamp,
    p_place: offer.place ?? null,
  });
  if (error) {
    throw error;
  }
  return data;
}

/**
 * Gives an enrolled child the days asked for, or some of them, in place of the seat they have. False
 * when a seat was given, taken or freed since the stamp was read.
 */
export async function acceptRequest(
  supabase: Db,
  id: string,
  request: { days: string[]; from: string | null; stamp: string; place: number | undefined }
) {
  const { data, error } = await supabase.rpc('asp_accept_place', {
    p_id: id,
    p_days: request.days,
    p_from: request.from,
    p_stamp: request.stamp,
    p_place: request.place ?? null,
  });
  if (error) {
    throw error;
  }
  return data;
}

/** Copies an entry's contact details to the same family's entry for another year. */
export async function updateTwinContacts(supabase: Db, id: string) {
  const { data, error } = await supabase
    .from('asp_waitlist')
    .select('request_id, child_name, date_of_birth, parent_name, parent_email, parent_phone')
    .eq('id', id)
    .maybeSingle();
  if (error) {
    throw error;
  }
  if (!data?.request_id) {
    return;
  }
  const { request_id: request, ...contacts } = data;
  const { error: failed } = await supabase
    .from('asp_waitlist')
    .update(contacts)
    .eq('request_id', request)
    .neq('id', id)
    .in('status', ['waiting', 'offered']);
  if (failed) {
    throw failed;
  }
}

/** The school an entry pointed at when a form was opened. */
export interface Identity {
  school_id: string | null;
  prospect_id: string | null;
  school_name: string | null;
}

/**
 * Changes an entry's details, or moves it on: `from` names the statuses it may be in, and
 * `identity` the school it must still point at, so an entry someone else changed meanwhile is left
 * alone. Returns false when nothing matched.
 */
export async function updateWaitlistEntry(
  supabase: Db,
  id: string,
  input: Update<'asp_waitlist'>,
  guard: { from: readonly ('waiting' | 'offered' | 'declined')[]; identity?: Identity }
) {
  let query = supabase.from('asp_waitlist').update(input).eq('id', id).in('status', guard.from);
  const { identity } = guard;
  for (const key of identity ? (['school_id', 'prospect_id', 'school_name'] as const) : []) {
    const value = identity?.[key] ?? null;
    query = value === null ? query.is(key, null) : query.eq(key, value);
  }
  const { data, error } = await query.select('id');
  if (error) {
    throw error;
  }
  return data.length > 0;
}

export async function deleteWaitlistEntry(supabase: Db, id: string) {
  const { error } = await supabase.from('asp_waitlist').delete().eq('id', id);
  if (error) {
    throw error;
  }
}

/**
 * Moves a waiting entry from one place in line to another. `seen` is the list the places were worked
 * out from: false when it has changed since.
 */
export async function moveOnWaitlist(
  supabase: Db,
  id: string,
  { from, to, seen }: { from: number; to: number; seen: Record<string, number | null> }
) {
  const { data, error } = await supabase.rpc('asp_move_on_waitlist', {
    p_id: id,
    p_from: from,
    p_to: to,
    p_seen: seen,
  });
  if (error) {
    throw error;
  }
  return data;
}

/** Creates the child from an entry and marks it enrolled, in one transaction. */
export async function enrollFromWaitlist(
  supabase: Db,
  entry: { id: string; opened: Identity },
  child: { student: object; enrollment: object; parents: object[] }
) {
  const { data, error } = await supabase.rpc('asp_enroll_from_waitlist', {
    p_waitlist_id: entry.id,
    p_opened: entry.opened as unknown as Json,
    p_student: child.student as Json,
    p_enrollment: child.enrollment as Json,
    p_guardians: child.parents as Json,
  });
  if (error) {
    throw error;
  }
  return data;
}

/** Every child's name and status, for the "same name as a student" tag. */
export async function getStudentNamesAndStatus(supabase: Db) {
  const { data, error } = await supabase.from('asp_students').select('name, status');
  if (error) {
    throw error;
  }
  return data;
}

/** Parents of active children, for the "sibling enrolled" tag. */
export async function getActiveParentContacts(supabase: Db) {
  const { data, error } = await supabase
    .from('asp_guardians')
    .select('email, phone, asp_students!inner(status)')
    .eq('asp_students.status', 'active');
  if (error) {
    throw error;
  }
  return data.map(({ email, phone }) => ({ email, phone }));
}

const PAGE = 1000;

/**
 * The gym's current members (Active or On Hold on the roster), every page of them: the API returns
 * at most 1,000 rows a request. Empty if the gym's table can't be read.
 */
export async function getGymMembers(supabase: Db) {
  const members = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('members')
      .select('name, status, membership_type, email, phone')
      .in('status', ['Active', 'On Hold'])
      .order('id')
      .range(from, from + PAGE - 1);
    if (error) {
      // The waitlist still opens without the gym tag, but the failure is logged to be fixed.
      logger.error('Could not read the gym members for the waitlist', error);
      return [];
    }
    members.push(...data);
    if (data.length < PAGE) {
      return members;
    }
  }
}
