'use server';

import { revalidatePath } from 'next/cache';
import { logger } from '@/asp/_lib/logger';
import { recalculatePlans } from '@/asp/_lib/routes/open-plan';
import { getAuthorizedUser, requireOwner } from '@/asp/_lib/security/authorization';
import { createDistanceService, MapLimitError } from '@/asp/_lib/services/distance';
import {
  SETTINGS,
  type SettingName,
  type SettingScope,
  validateSettings,
} from '@/asp/_lib/settings/definitions';
import type { Db } from '@/asp/_lib/supabase/db';
import { createClient } from '@/asp/_lib/supabase/server';
import { getSystemSettings, resetSetting, saveSettings } from '@/asp/_lib/supabase/settings';
import type { Json } from '@/asp/_lib/supabase/types';

async function ownerClient() {
  const supabase = await createClient();
  requireOwner(await getAuthorizedUser(supabase));
  return supabase;
}

export async function saveSettingsAction(
  scope: SettingScope | SettingScope[],
  form: Record<string, unknown>
) {
  const supabase = await ownerClient();
  const { values, errors } = validateSettings(scope, form);
  if (errors) {
    return { error: errors };
  }
  await saveSettings(supabase, values as { [key: string]: Json });
  await recalculatePlans(supabase);
  revalidatePath('/asp', 'layout');
  return {};
}

export async function resetSettingAction(name: SettingName) {
  const supabase = await ownerClient();
  if (!Object.hasOwn(SETTINGS, name)) {
    throw new Error('Unknown setting');
  }
  await resetSetting(supabase, SETTINGS[name].key);
  await recalculatePlans(supabase);
  revalidatePath('/asp', 'layout');
}

interface RouteOrigin {
  routeOriginAddress: string | null;
  routeOriginLat: number | null;
  routeOriginLng: number | null;
}

/** Coordinates for the address, reusing the saved ones when unchanged. Null if not found. */
async function resolveOrigin(
  supabase: Db,
  address: string,
  current: RouteOrigin
): Promise<RouteOrigin | null> {
  if (!address) {
    return { routeOriginAddress: null, routeOriginLat: null, routeOriginLng: null };
  }
  const { routeOriginLat, routeOriginLng } = current;
  const unchanged = address === current.routeOriginAddress;
  if (unchanged && routeOriginLat !== null && routeOriginLng !== null) {
    return { routeOriginAddress: address, routeOriginLat, routeOriginLng };
  }
  const location = await createDistanceService(supabase).geocode(address);
  return location
    ? { routeOriginAddress: address, routeOriginLat: location.lat, routeOriginLng: location.lng }
    : null;
}

export async function saveRouteOriginAction(address: string) {
  const supabase = await ownerClient();
  const current = await getSystemSettings(supabase);
  const origin = await resolveOrigin(supabase, address.trim(), current).catch((error: unknown) => {
    logger.error('Could not look up the route origin', error);
    return error instanceof MapLimitError
      ? error
      : new Error('Google Maps did not answer. Try again.');
  });
  if (origin instanceof Error) {
    return { error: origin.message };
  }
  if (!origin) {
    return {
      error: process.env.GOOGLE_MAPS_API_KEY
        ? 'Google Maps could not find coordinates for that address.'
        : 'Google Maps API key is not configured. Add GOOGLE_MAPS_API_KEY to geocode addresses.',
    };
  }
  await saveSettings(supabase, {
    route_origin_address: origin.routeOriginAddress,
    route_origin_lat: origin.routeOriginLat,
    route_origin_lng: origin.routeOriginLng,
  });
  revalidatePath('/asp', 'layout');
  return {};
}
