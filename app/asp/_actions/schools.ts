'use server';

import { revalidatePath } from 'next/cache';
import type { z } from 'zod';
import { logger } from '@/asp/_lib/logger';
import { recalculatePlans } from '@/asp/_lib/routes/open-plan';
import { createSchoolSchema, updateSchoolSchema } from '@/asp/_lib/schemas/school';
import { createDistanceService, hasMapsKey, type LatLng } from '@/asp/_lib/services/distance';
import { loadYear } from '@/asp/_lib/services/school-year';
import type { Db } from '@/asp/_lib/supabase/db';
import { refusable, refusal, YEAR_IS_OVER } from '@/asp/_lib/supabase/errors';
import { saveYearSchool } from '@/asp/_lib/supabase/school-years';
import * as schoolsDb from '@/asp/_lib/supabase/schools';
import { createClient } from '@/asp/_lib/supabase/server';

type Place = { address: string | null; lat: number | null; lng: number | null };

/** Where an address is, or null when Google can't be asked right now. */
async function findOnMap(supabase: Db, address: string): Promise<LatLng | null> {
  if (!hasMapsKey()) {
    return null;
  }
  let location: LatLng | null;
  try {
    location = await createDistanceService(supabase).geocode(address);
  } catch (error) {
    logger.error('Could not look up a school address', error);
    return null;
  }
  if (!location) {
    throw new Error('Google Maps could not find coordinates for that school address.');
  }
  return location;
}

/**
 * The school with its address found on the map. Only a new address (or one never found) is looked
 * up. When Google can't be asked right now the school still saves, and the waitlist's drive-time
 * lookup finds it later; an address Google doesn't know is refused, to be corrected.
 */
async function withGeocodedAddress<T extends { address?: string | null | undefined }>(
  supabase: Db,
  input: T,
  saved?: Place
) {
  if (!Object.hasOwn(input, 'address')) {
    return input;
  }

  const address = input.address?.trim();
  if (!address) {
    return { ...input, address: null, lat: null, lng: null };
  }

  const same = saved?.address?.trim() === address;
  if (same && saved.lat !== null && saved.lng !== null) {
    return { ...input, address };
  }
  // Coordinates of another address are worse than none.
  const unplaced = same ? { ...input, address } : { ...input, address, lat: null, lng: null };
  const location = await findOnMap(supabase, address);
  return location ? { ...input, address, ...location } : unplaced;
}

export async function createSchoolAction(formData: Record<string, unknown>) {
  const parsed = createSchoolSchema.safeParse(formData);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }

  const supabase = await createClient();
  let input: Awaited<ReturnType<typeof withGeocodedAddress<typeof parsed.data>>>;
  try {
    input = await withGeocodedAddress(supabase, parsed.data);
  } catch (error) {
    return {
      error: {
        address: [error instanceof Error ? error.message : 'Could not geocode school address.'],
      },
    };
  }

  const saved = await refusable(() => schoolsDb.createSchool(supabase, input));
  revalidatePath('/asp/schools');
  return saved;
}

function splitTimes<T extends z.infer<typeof updateSchoolSchema>>(input: T) {
  const { standard_dismissal_time, early_dismissal_time, weekday_dismissal_times, ...rest } = input;
  const times = {
    standard_dismissal_time: standard_dismissal_time ?? null,
    early_dismissal_time: early_dismissal_time ?? null,
    weekday_dismissal_times: weekday_dismissal_times ?? {},
  };
  return { rest, times };
}

async function saveYearTimes(
  supabase: Db,
  save: { yearId: string; schoolId: string; times: ReturnType<typeof splitTimes>['times'] }
) {
  const { years, today } = await loadYear(supabase);
  const year = years.find((item) => item.id === save.yearId);
  if (!year || year.ends_on < today) {
    throw refusal(YEAR_IS_OVER);
  }
  await saveYearSchool(supabase, {
    school_year_id: year.id,
    school_id: save.schoolId,
    ...save.times,
    confirmed_on: today,
  });
}

/** Saves a school. With a year that isn't the current one, its times are saved for that year only. */
export async function updateSchoolAction(
  id: string,
  formData: Record<string, unknown>,
  yearId?: string
) {
  const parsed = updateSchoolSchema.safeParse(formData);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }

  const supabase = await createClient();
  let input: Awaited<ReturnType<typeof withGeocodedAddress<typeof parsed.data>>>;
  try {
    input = await withGeocodedAddress(
      supabase,
      parsed.data,
      await schoolsDb.getSchoolPlace(supabase, id)
    );
  } catch (error) {
    return {
      error: {
        address: [error instanceof Error ? error.message : 'Could not geocode school address.'],
      },
    };
  }

  const { rest, times } = splitTimes(input);
  if (yearId) {
    const saved = await refusable(() => saveYearTimes(supabase, { yearId, schoolId: id, times }));
    if ('error' in saved) {
      return saved;
    }
  }
  const saved = await refusable(() => schoolsDb.updateSchool(supabase, id, yearId ? rest : input));
  await recalculatePlans(supabase);
  revalidatePath('/asp/schools');
  return saved;
}

export async function deleteSchoolAction(id: string) {
  const supabase = await createClient();
  try {
    await schoolsDb.deleteSchool(supabase, id);
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23503') {
      return {
        error:
          'This school is linked to students, calendar rules, or route history. Move or remove those records first, or mark the school inactive.',
      };
    }

    throw error;
  }

  revalidatePath('/asp/schools');
  return { success: true };
}
