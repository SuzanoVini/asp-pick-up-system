import type { Db } from '@/asp/_lib/supabase/db';
import type { GeocodingService, LatLng } from './types';

/** Today's Google Maps allowance is used up: nothing more is asked until tomorrow. */
export class MapLimitError extends Error {
  constructor() {
    super("Today's Google Maps limit is used up. It starts again at midnight.");
    this.name = 'MapLimitError';
  }
}

/** Asks Google only after taking the request from the day's allowance, kept in the database. */
export class BudgetedDistanceService implements GeocodingService {
  private inner: GeocodingService;
  private supabase: Db;

  constructor(inner: GeocodingService, supabase: Db) {
    this.inner = inner;
    this.supabase = supabase;
  }

  async geocode(address: string) {
    if (!address.trim()) {
      return null;
    }
    await this.take('geocoding');
    return this.inner.geocode(address);
  }

  async distance(from: LatLng, to: LatLng) {
    await this.take('routes');
    return this.inner.distance(from, to);
  }

  private async take(service: 'geocoding' | 'routes') {
    const { data, error } = await this.supabase.rpc('asp_take_map_call', { p_service: service });
    if (error) {
      throw error;
    }
    if (!data) {
      throw new MapLimitError();
    }
  }
}
