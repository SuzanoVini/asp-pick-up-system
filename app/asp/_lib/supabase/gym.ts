import { z } from 'zod';
import { logger } from '@/asp/_lib/logger';
import type { Db } from '@/asp/_lib/supabase/db';

const PAGE = 1000;

/** Every gym member's name, to link a child by hand. */
export async function getGymMemberNames(supabase: Db) {
  const members: { id: string; name: string }[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('members')
      .select('id, name')
      .order('id')
      .range(from, from + PAGE - 1);
    if (error) {
      // Children can still be edited without the list.
      logger.error('Could not read the gym members', error);
      return [];
    }
    members.push(...data.flatMap(({ id, name }) => (name ? [{ id, name }] : [])));
    if (data.length < PAGE) {
      return members;
    }
  }
}

const noticesSchema = z.array(
  z.object({
    kind: z.enum([
      'leaving',
      'ended',
      'unsure',
      'returned',
      'before_start',
      'dropped',
      'not_linked',
      'signed_up',
      'signup_added',
      'same_child',
    ]),
    student_id: z.string().nullable(),
    name: z.string(),
    on_date: z.string().nullable(),
  })
);
export type GymNotice = z.infer<typeof noticesSchema>[number];

/** Brings children in line with the gym app's cancellations, and says what changed or is missing. */
export async function getGymNotices(supabase: Db): Promise<GymNotice[]> {
  const { data, error } = await supabase.rpc('asp_gym_notices');
  const notices = noticesSchema.safeParse(data);
  if (error || !notices.success) {
    // Today's children and routes matter more than the notices.
    logger.error('Could not read the gym notices', error ?? notices.error);
    return [];
  }
  return notices.data;
}
