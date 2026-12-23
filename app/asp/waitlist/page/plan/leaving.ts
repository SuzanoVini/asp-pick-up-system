import type { Db } from '@/asp/_lib/supabase/db';
import { getEntryYear, updateWaitlistEntry } from '@/asp/_lib/supabase/waitlist';
import { loadPlanInputs, planFrom } from './load-plan';

/**
 * Runs something that takes a waiting entry off the list. Its place in line is noted on it first, so
 * the database can move up the families held by hand below it as the entry leaves; if it doesn't
 * leave after all, the note is taken back. With nobody held in place there is nothing to do.
 */
export async function leaving<T>(
  supabase: Db,
  entryId: string,
  run: () => Promise<T>,
  left: (result: T) => boolean
): Promise<T> {
  const inputs = await loadPlanInputs(supabase, await getEntryYear(supabase, entryId));
  const held = inputs.entries.some((e) => e.status === 'waiting' && e.manual_position !== null);
  const place = held ? planFrom(inputs).plan.places[entryId] : undefined;
  if (place === undefined) {
    return run();
  }
  const note = (position: number | null) =>
    updateWaitlistEntry(supabase, entryId, { manual_position: position }, { from: ['waiting'] });
  const before = inputs.entries.find((e) => e.id === entryId)?.manual_position ?? null;
  await note(place);
  let gone = false;
  try {
    const result = await run();
    gone = left(result);
    return result;
  } finally {
    if (!gone) {
      await note(before);
    }
  }
}
