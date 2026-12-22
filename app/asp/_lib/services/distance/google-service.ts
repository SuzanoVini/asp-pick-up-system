import { MapLimitError } from './budget';
import type { DistanceResult, GeocodingService, LatLng } from './types';

// Geocoding API v4 and the Routes API: the current Google Maps APIs, and the ones a free
// Maps Demo Key can call. The older geocode/json and Distance Matrix endpoints need billing.
const GEOCODE_URL = 'https://geocode.googleapis.com/v4/geocode/address/';
// A lookup that hangs mustn't hold up a save or a live check.
const TIMEOUT_MS = 10_000;
const ROUTES_URL = 'https://routes.googleapis.com/directions/v2:computeRoutes';

interface GeocodeResponse {
  // No match comes back as an empty object.
  results?: { location?: { latitude: number; longitude: number } }[];
}

interface RoutesResponse {
  // duration is a string of seconds, such as "638s".
  routes?: { distanceMeters?: number; duration?: string }[];
}

export class GoogleDistanceService implements GeocodingService {
  private apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async geocode(address: string): Promise<LatLng | null> {
    const trimmed = address.trim();
    if (!trimmed) {
      return null;
    }

    const response = await fetch(`${GEOCODE_URL}${encodeURIComponent(trimmed)}`, {
      headers: { 'X-Goog-Api-Key': this.apiKey, 'X-Goog-FieldMask': 'results.location' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    refuseOverLimit(response);
    if (!response.ok) {
      throw new Error(`Google Maps geocoding failed with HTTP ${response.status}`);
    }

    const location = ((await response.json()) as GeocodeResponse).results?.[0]?.location;
    return location ? { lat: location.latitude, lng: location.longitude } : null;
  }

  async distance(from: LatLng, to: LatLng): Promise<DistanceResult | null> {
    const response = await fetch(ROUTES_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': this.apiKey,
        'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration',
      },
      body: JSON.stringify({
        origin: waypoint(from),
        destination: waypoint(to),
        travelMode: 'DRIVE',
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    refuseOverLimit(response);
    if (!response.ok) {
      throw new Error(`Google Maps routes failed with HTTP ${response.status}`);
    }

    const route = ((await response.json()) as RoutesResponse).routes?.[0];
    if (route?.distanceMeters === undefined || route.duration === undefined) {
      return null;
    }
    return {
      km: Math.round(route.distanceMeters / 10) / 100,
      minutes: Math.max(1, Math.round(Number.parseFloat(route.duration) / 60)),
    };
  }
}

/** Google's own limit, which other apps on the same key also use up. */
function refuseOverLimit(response: Response) {
  if (response.status === 429) {
    throw new MapLimitError();
  }
}

function waypoint(point: LatLng) {
  return { location: { latLng: { latitude: point.lat, longitude: point.lng } } };
}
