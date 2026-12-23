import { defaultStartDate } from '@/asp/_lib/schemas/add-child';
import { hasMapsKey } from '@/asp/_lib/services/distance';
import { createClient } from '@/asp/_lib/supabase/server';
import { refreshStatuses } from '@/asp/_lib/supabase/students';
import * as waitlistDb from '@/asp/_lib/supabase/waitlist';
import { yearName } from '@/asp/_lib/utils/school-year';
import { waitlistTags } from './flags';
import { loadPlanInputs, planFrom } from './plan/load-plan';
import { fitLevel } from './plan/order';
import { outlook } from './plan/outlook';
import { assumptionsOf, brokenPromises } from './plan/promises';

// Waiting first in order of position, then offers, then what is settled (newest first, as loaded).
const STATUS_ORDER: Record<string, number> = { waiting: 0, offered: 1 };

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
const named = ({ id, name }: { id: string; name: string }) => ({ id, name });

export async function loadWaitlist(asked?: string) {
  const supabase = await createClient();
  await refreshStatuses(supabase);
  const [inputs, students, members] = await Promise.all([
    loadPlanInputs(supabase, asked),
    waitlistDb.getStudentNamesAndStatus(supabase),
    waitlistDb.getGymMembers(supabase),
  ]);
  const { settings, schools, prospects, parents, year, future } = inputs;
  const { settings: _settings, before: _before, ...choice } = inputs.choice;
  const { today } = choice;
  const { plan } = planFrom(inputs);
  const later = outlook(inputs, plan, (enrolled) => planFrom({ ...inputs, enrolled }).plan);
  const confirmed = new Set(schools.filter((school) => school.confirmed).map(({ id }) => id));
  const tags = waitlistTags(inputs.entries, { students, parents, members });
  const rank = (entry: { id: string; status: string }) =>
    (STATUS_ORDER[entry.status] ?? 2) * 100_000 + (plan.places[entry.id] ?? 0);
  return {
    // An older entry with only a typed school is shown as the listed school of that name. What the
    // database holds is kept for edits.
    entries: inputs.entries
      .map((entry, index) => ({ entry, stored: inputs.stored[index] ?? entry, index }))
      .sort((a, b) => rank(a.entry) - rank(b.entry) || a.index - b.index)
      .map(({ entry, stored }) => ({
        ...entry,
        stored: {
          school_id: stored.school_id,
          prospect_id: stored.prospect_id,
          school_name: stored.school_name,
        },
        tags: tags.get(entry.id) ?? [],
        place: plan.places[entry.id] ?? null,
        automaticPlace: plan.automatic[entry.id] ?? null,
        fit: plan.fits[entry.id] ?? null,
        fitLevel: fitLevel(plan.fits[entry.id]),
        later: later[entry.id] ?? null,
        /** For a child with a seat in this year: accepted in place of it, not enrolled again. */
        isRequest: Boolean(
          entry.wanted_days && entry.student_id && inputs.holders.has(entry.student_id)
        ),
        assumes: assumptionsOf({
          entry,
          fit: plan.fits[entry.id],
          future,
          confirmed: confirmed.has(entry.school_id ?? ''),
        }),
      })),
    schools: schools
      .filter((school) => school.status === 'active')
      .map((school) => ({ ...named(school), served: plan.served.includes(school.id) }))
      .sort(byName),
    // Names of every school, switched off ones too, for entries that already point at one.
    schoolNames: Object.fromEntries(schools.map((school) => [school.id, school.name])),
    // Schools no child has enrolled from yet.
    prospects: prospects.map(named),
    today,
    plan,
    broken: brokenPromises(inputs.entries, plan),
    choice: { ...choice, year },
    /** The list's year, as pages and actions take it. */
    year: year.starts_on.slice(0, 4),
    yearId: year.id,
    future,
    /** The lists a new family can go on. */
    lists: choice.years.map((item) => ({ id: item.id, name: yearName(item) })),
    unanswered: inputs.enrolled.filter((row) => row.status === 'pending').length,
    maps: {
      connected: hasMapsKey(),
      used: inputs.mapCalls,
      limit: settings.mapDailyLimit,
      padding: settings.trafficPaddingPercent,
    },
    siblingsFirst: settings.waitlistOrder === 'siblings_first',
    newChild: {
      start_date: defaultStartDate(today, year.starts_on),
      end_date: year.ends_on,
      contract_days: settings.usualDays,
      required: settings.requiredChildFields,
    },
  };
}

export type WaitlistData = Awaited<ReturnType<typeof loadWaitlist>>;
export type WaitlistRow = WaitlistData['entries'][number];
