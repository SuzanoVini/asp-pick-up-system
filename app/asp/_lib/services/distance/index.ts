import type { Db } from '@/asp/_lib/supabase/db';
import { BudgetedDistanceService } from './budget';
import { GoogleDistanceService } from './google-service';
import { NullDistanceService } from './null-service';
import type { GeocodingService } from './types';

export const hasMapsKey = () => Boolean(process.env.GOOGLE_MAPS_API_KEY);

/** Google Maps within the day's allowance, or a stand-in that finds nothing when there is no key. */
export function createDistanceService(supabase: Db): GeocodingService {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;

  if (apiKey) {
    return new BudgetedDistanceService(new GoogleDistanceService(apiKey), supabase);
  }

  return new NullDistanceService();
}

export { MapLimitError } from './budget';
export type { DistanceResult, GeocodingService, LatLng } from './types';
