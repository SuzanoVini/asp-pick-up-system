'use server';

import { revalidatePath } from 'next/cache';
import { getAuthorizedUser, requireOwner } from '@/lib/security/authorization';
import { createDistanceService } from '@/lib/services/distance';
import { createClient } from '@/lib/supabase/server';
import { getSystemSettings, updateSetting } from '@/lib/supabase/settings';

interface RouteOrigin {
  routeOriginAddress: string | null;
  routeOriginLat: number | null;
  routeOriginLng: number | null;
}

/** Coordinates for the address, reusing the saved ones when unchanged. Null if not found. */
async function resolveOrigin(address: string, current: RouteOrigin): Promise<RouteOrigin | null> {
  if (!address) {
    return { routeOriginAddress: null, routeOriginLat: null, routeOriginLng: null };
  }
  const { routeOriginLat, routeOriginLng } = current;
  const unchanged = address === current.routeOriginAddress;
  if (unchanged && routeOriginLat !== null && routeOriginLng !== null) {
    return { routeOriginAddress: address, routeOriginLat, routeOriginLng };
  }
  const location = await createDistanceService().geocode(address);
  return location
    ? { routeOriginAddress: address, routeOriginLat: location.lat, routeOriginLng: location.lng }
    : null;
}

export async function updateSettingsAction(formData: {
  appName: string;
  timezone: string;
  defaultDismissalTime: string;
  defaultEarlyDismissalTime: string;
  routeOriginAddress: string;
}) {
  const supabase = await createClient();
  const user = await getAuthorizedUser(supabase);
  requireOwner(user);

  const currentSettings = await getSystemSettings(supabase);
  const address = formData.routeOriginAddress.trim();
  const origin = await resolveOrigin(address, currentSettings);
  if (!origin) {
    return {
      error: {
        routeOriginAddress: [
          process.env.GOOGLE_MAPS_API_KEY
            ? 'Google Maps could not find coordinates for that address.'
            : 'Google Maps API key is not configured. Add GOOGLE_MAPS_API_KEY to geocode addresses.',
        ],
      },
    };
  }

  await updateSetting(supabase, 'app_name', formData.appName.trim());
  await updateSetting(supabase, 'timezone', formData.timezone);
  await updateSetting(supabase, 'default_dismissal_time', formData.defaultDismissalTime);
  await updateSetting(supabase, 'default_early_dismissal_time', formData.defaultEarlyDismissalTime);
  await updateSetting(supabase, 'route_origin_address', origin.routeOriginAddress);
  await updateSetting(supabase, 'route_origin_lat', origin.routeOriginLat);
  await updateSetting(supabase, 'route_origin_lng', origin.routeOriginLng);

  revalidatePath('/settings');
  revalidatePath('/route-management');
  return {
    success: true,
    settings: origin,
  };
}
