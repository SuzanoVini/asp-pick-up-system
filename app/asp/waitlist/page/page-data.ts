import { defaultStartDate } from '@/asp/_lib/schemas/add-child';
import { getSchoolNames } from '@/asp/_lib/supabase/schools';
import { createClient } from '@/asp/_lib/supabase/server';
import { getSystemSettings } from '@/asp/_lib/supabase/settings';
import * as waitlistDb from '@/asp/_lib/supabase/waitlist';
import { todayInTimeZone } from '@/asp/_lib/utils/dates';
import { queuePlaces, waitlistTags, withListedSchool } from './flags';
import { loadSchoolsPlan } from './plan/load-plan';

// Waiting first in queue order, then offers, then what is settled (newest first, as loaded).
const STATUS_ORDER: Record<string, number> = { waiting: 0, offered: 1 };

export async function loadWaitlist() {
  const supabase = await createClient();
  const [entries, schools, allSchools, settings, students, parents, members, planned] =
    await Promise.all([
      waitlistDb.getWaitlist(supabase),
      getSchoolNames(supabase, 'active'),
      getSchoolNames(supabase),
      getSystemSettings(supabase),
      waitlistDb.getStudentNamesAndStatus(supabase),
      waitlistDb.getActiveParentContacts(supabase),
      waitlistDb.getGymMembers(supabase),
      loadSchoolsPlan(supabase),
    ]);
  const today = todayInTimeZone(settings.timezone);
  // An older entry with only a typed school counts as the listed school of that name, here and in
  // the plan, so it shares that school's queue. What the database holds is kept for edits.
  const linked = entries.map((entry) => ({
    ...withListedSchool(entry, schools),
    stored: {
      school_id: entry.school_id,
      prospect_id: entry.prospect_id,
      school_name: entry.school_name,
    },
  }));
  const tags = waitlistTags(linked, { students, parents, members });
  const places = queuePlaces(linked, tags, settings.waitlistOrder === 'siblings_first');
  const rank = (entry: (typeof linked)[number]) =>
    (STATUS_ORDER[entry.status] ?? 2) * 10_000 + (places.get(entry.id) ?? 0);
  return {
    entries: linked
      .map((entry, index) => ({ entry, index }))
      .sort((a, b) => rank(a.entry) - rank(b.entry) || a.index - b.index)
      .map(({ entry }) => ({
        ...entry,
        tags: tags.get(entry.id) ?? [],
        place: places.get(entry.id) ?? null,
      })),
    schools,
    // Names of every school, switched off ones too, for entries that already point at one.
    schoolNames: Object.fromEntries(allSchools.map((school) => [school.id, school.name])),
    // Schools not served yet, waiting for their first child.
    prospects: planned.prospects.map(({ id, name }) => ({ id, name })),
    today,
    plan: planned.plan,
    newChild: {
      start_date: defaultStartDate(today, settings.programStart),
      end_date: settings.programEnd,
      contract_days: settings.usualDays,
      required: settings.requiredChildFields,
    },
  };
}

export type WaitlistData = Awaited<ReturnType<typeof loadWaitlist>>;
export type WaitlistRow = WaitlistData['entries'][number];
