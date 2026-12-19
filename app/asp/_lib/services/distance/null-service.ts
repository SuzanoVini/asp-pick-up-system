import type { DistanceResult, GeocodingService, LatLng } from './types';

export class NullDistanceService implements GeocodingService {
  geocode(_address: string): Promise<LatLng | null> {
    return Promise.resolve(null);
  }

  async distance(_from: LatLng, _to: LatLng): Promise<DistanceResult | null> {
    return Promise.resolve(null);
  }
}
