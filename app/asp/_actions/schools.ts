'use server';

import { revalidatePath } from 'next/cache';
import { logger } from '@/asp/_lib/logger';
import { recalculatePlans } from '@/asp/_lib/routes/open-plan';
import { createSchoolSchema, updateSchoolSchema } from '@/asp/_lib/schemas/school';
import { createDistanceService, hasMapsKey, type LatLng } from '@/asp/_lib/services/distance';
import type { Db } from '@/asp/_lib/supabase/db';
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

  const data = await schoolsDb.createSchool(supabase, input);

  revalidatePath('/asp/schools');
  return { data };
}

export async function updateSchoolAction(id: string, formData: Record<string, unknown>) {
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

  const data = await schoolsDb.updateSchool(supabase, id, input);
  await recalculatePlans(supabase);

  revalidatePath('/asp/schools');
  return { data };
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
