'use server';

import { revalidatePath } from 'next/cache';
import type { z } from 'zod';
import { logger } from '@/asp/_lib/logger';
import { type SchoolCheckInput, schoolCheckSchema } from '@/asp/_lib/schemas/waitlist';
import { getAuthorizedUser, requireOwner } from '@/asp/_lib/security/authorization';
import { createDistanceService, hasMapsKey, MapLimitError } from '@/asp/_lib/services/distance';
import type { Db } from '@/asp/_lib/supabase/db';
import { createClient } from '@/asp/_lib/supabase/server';
import { getSystemSettings } from '@/asp/_lib/supabase/settings';
import { findSchoolNamed } from '@/asp/_lib/supabase/waitlist-plan';
import { todayInTimeZone } from '@/asp/_lib/utils/dates';
import { type ProspectRow, placeKey } from '@/asp/waitlist/page/plan/build';
import { measureDrives } from '@/asp/waitlist/page/plan/measure';

type SchoolCheck = z.infer<typeof schoolCheckSchema>;

/** Stands for the family (and its school) being checked, never stored. */
const LEAD_ID = 'lead';

/** Looks up the drive times the seating plan is missing, the most useful first, and saves them. */
export async function lookUpDriveTimesAction(year?: string) {
  const supabase = await createClient();
  requireOwner(await getAuthorizedUser(supabase));
  const { measured } = await measureDrives(supabase, undefined, year);
  revalidatePath('/asp/waitlist');
  return measured;
}

/** The school a family asks about, as the plan reads it: known already, or found on the map now. */
async function leadSchool(supabase: Db, { newSchool, school_id, prospect_id }: SchoolCheck) {
  if (!newSchool) {
    return { school_id, prospect_id, prospect: null };
  }
  const known = await findSchoolNamed(supabase, newSchool.name);
  if (known) {
    return { school_id: known.school_id, prospect_id: known.prospect_id, prospect: null };
  }
  if (!hasMapsKey()) {
    return { error: "Google Maps isn't connected, so a new school can't be checked." };
  }
  const maps = createDistanceService(supabase);
  const at = await maps.geocode(newSchool.address).catch((error: unknown) => {
    logger.error('Could not place a school to check', error);
    return error instanceof MapLimitError
      ? error.message
      : 'Google Maps did not answer. Try again.';
  });
  if (typeof at === 'string') {
    return { error: at };
  }
  if (!at) {
    return { error: "Google Maps couldn't find that address. Check it and try again." };
  }
  const prospect = {
    id: LEAD_ID,
    name: newSchool.name,
    address: newSchool.address,
    dismissal_time: newSchool.dismissal_time,
    ...at,
  };
  return { school_id: null, prospect_id: LEAD_ID, prospect };
}

type Drives = Awaited<ReturnType<typeof measureDrives>>;

/** The family's part of the plan, with the names its trips and stops need. */
function answerFrom(
  { plan, inputs, measured }: Drives,
  key: string | null,
  added: ProspectRow | null
) {
  const names = [
    ...inputs.schools.map((s) => [s.id, s.name]),
    ...[...inputs.prospects, ...(added ? [added] : [])].map((p) => [`prospect:${p.id}`, p.name]),
  ];
  const school = plan.schools.find((s) => s.key === key);
  return {
    fit: plan.fits[LEAD_ID] ?? null,
    place: plan.places[LEAD_ID] ?? null,
    waiting: Object.keys(plan.places).length,
    /** Children the school has with this one: waiting, offered or enrolled. */
    children: (school?.demand ?? 1) + (school?.enrolled ?? 0),
    minimum: plan.minimum,
    deadline: plan.deadline,
    trips: plan.trips,
    schoolNames: Object.fromEntries(names) as Record<string, string>,
    located: plan.gymLocated && !plan.unlocated.some((place) => place === key),
    measured,
  };
}

/**
 * What a family asking today would get: how they fit the routes each day and their place in line,
 * worked out as if they had just been added. Nothing is added to the waitlist; the drive times found
 * are kept for next time.
 */
export async function checkSchoolAction(form: SchoolCheckInput, year?: string) {
  const parsed = schoolCheckSchema.safeParse(form);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Check the form.' };
  }
  const supabase = await createClient();
  requireOwner(await getAuthorizedUser(supabase));
  const school = await leadSchool(supabase, parsed.data);
  if ('error' in school) {
    return { error: school.error };
  }
  const { timezone } = await getSystemSettings(supabase);
  const entry = {
    id: LEAD_ID,
    status: 'waiting',
    waitlisted_on: todayInTimeZone(timezone),
    created_at: new Date().toISOString(),
    school_id: school.school_id,
    prospect_id: school.prospect_id,
    date_of_birth: parsed.data.date_of_birth ?? null,
    intended_days: parsed.data.intended_days,
    offered_on: null,
    manual_position: null,
  };
  const { plan, inputs, measured } = await measureDrives(
    supabase,
    { entry, prospect: school.prospect },
    year
  );
  revalidatePath('/asp/waitlist');
  return { result: answerFrom({ plan, inputs, measured }, placeKey(entry), school.prospect) };
}
