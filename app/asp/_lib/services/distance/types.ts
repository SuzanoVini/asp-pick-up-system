export interface LatLng {
  lat: number;
  lng: number;
}

export interface DistanceResult {
  km: number;
  minutes: number;
}

export interface GeocodingService {
  geocode(address: string): Promise<LatLng | null>;
  distance(from: LatLng, to: LatLng): Promise<DistanceResult | null>;
}
