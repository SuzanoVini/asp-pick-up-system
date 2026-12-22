import type { Db } from '@/asp/_lib/supabase/db';
import { BudgetedDistanceService, MapLimitError } from '../budget';
import { buildCacheKey } from '../cache';
import { GoogleDistanceService } from '../google-service';
import { createDistanceService } from '../index';
import { NullDistanceService } from '../null-service';
import type { LatLng } from '../types';

describe('NullDistanceService', () => {
  const service = new NullDistanceService();

  it('geocode returns null without throwing', async () => {
    const result = await service.geocode('123 Test St');
    expect(result).toBeNull();
  });

  it('distance returns null without throwing', async () => {
    const from: LatLng = { lat: 49.2, lng: -123.1 };
    const to: LatLng = { lat: 49.3, lng: -123.2 };
    const result = await service.distance(from, to);
    expect(result).toBeNull();
  });
});

describe('buildCacheKey', () => {
  const from: LatLng = { lat: 49.26383, lng: -123.13828 };
  const to: LatLng = { lat: 49.27191, lng: -123.15012 };

  it('produces deterministic keys', () => {
    const key1 = buildCacheKey('google_maps', from, to, 'driving');
    const key2 = buildCacheKey('google_maps', from, to, 'driving');
    expect(key1).toEqual(key2);
  });

  it('same inputs produce identical keys', () => {
    const a = buildCacheKey('google_maps', from, to, 'driving');
    const b = buildCacheKey('google_maps', { ...from }, { ...to }, 'driving');
    expect(a).toEqual(b);
  });

  it('different inputs produce different keys', () => {
    const a = buildCacheKey('google_maps', from, to, 'driving');
    const b = buildCacheKey('google_maps', to, from, 'driving');
    expect(a).not.toEqual(b);
  });

  it('different providers produce different keys', () => {
    const a = buildCacheKey('google_maps', from, to, 'driving');
    const b = buildCacheKey('mapbox', from, to, 'driving');
    expect(a.provider).not.toEqual(b.provider);
  });

  it('rounds coordinates to 5 decimal places', () => {
    const preciseFrom: LatLng = { lat: 49.263829999, lng: -123.138280001 };
    const key = buildCacheKey('google_maps', preciseFrom, to, 'driving');
    expect(key.originLatLng).toBe('49.26383,-123.13828');
  });
});

describe('GoogleDistanceService', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('geocodes an address from the Google response', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({ results: [{ location: { latitude: 49.26383, longitude: -123.13828 } }] }),
    }) as jest.Mock;

    const service = new GoogleDistanceService('test-key');
    const result = await service.geocode('100 Test Street');

    expect(result).toEqual({ lat: 49.26383, lng: -123.13828 });
    expect(global.fetch).toHaveBeenCalledWith(
      'https://geocode.googleapis.com/v4/geocode/address/100%20Test%20Street',
      expect.objectContaining({
        headers: { 'X-Goog-Api-Key': 'test-key', 'X-Goog-FieldMask': 'results.location' },
      })
    );
  });

  it('returns null when Google geocoding has no results', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    }) as jest.Mock;

    const service = new GoogleDistanceService('test-key');
    await expect(service.geocode('unknown')).resolves.toBeNull();
  });

  it('maps route meters and seconds to km and minutes', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ routes: [{ distanceMeters: 12345, duration: '960s' }] }),
    }) as jest.Mock;

    const service = new GoogleDistanceService('test-key');
    const result = await service.distance(
      { lat: 49.26383, lng: -123.13828 },
      { lat: 49.27191, lng: -123.15012 }
    );

    expect(result).toEqual({ km: 12.35, minutes: 16 });
    expect(global.fetch).toHaveBeenCalledWith(
      'https://routes.googleapis.com/directions/v2:computeRoutes',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('throws when Google refuses the request', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 403 }) as jest.Mock;

    const service = new GoogleDistanceService('test-key');
    await expect(service.geocode('100 Test Street')).rejects.toThrow('HTTP 403');
  });
});

describe('createDistanceService factory', () => {
  const originalEnv = process.env.GOOGLE_MAPS_API_KEY;

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.GOOGLE_MAPS_API_KEY;
    } else {
      process.env.GOOGLE_MAPS_API_KEY = originalEnv;
    }
  });

  it('returns NullDistanceService when no API key', () => {
    delete process.env.GOOGLE_MAPS_API_KEY;
    const service = createDistanceService({} as Db);
    expect(service.constructor.name).toBe('NullDistanceService');
  });

  it('counts every Google request when an API key is set', () => {
    process.env.GOOGLE_MAPS_API_KEY = 'test-key-123';
    const service = createDistanceService({} as Db);
    expect(service.constructor.name).toBe('BudgetedDistanceService');
  });
});

describe('BudgetedDistanceService', () => {
  const point = { lat: 49.2, lng: -123.1 };
  const google = {
    geocode: jest.fn(() => Promise.resolve(point)),
    distance: jest.fn(() => Promise.resolve({ km: 1, minutes: 2 })),
  };
  const allowing = (data: boolean | null, error: Error | null = null) => {
    const rpc = jest.fn(() => Promise.resolve({ data, error }));
    return { rpc, service: new BudgetedDistanceService(google, { rpc } as unknown as Db) };
  };
  beforeEach(() => jest.clearAllMocks());

  it('takes each request from the allowance of its own service', async () => {
    const { rpc, service } = allowing(true);
    await service.geocode('1 Test Street');
    await service.distance(point, point);
    expect(rpc.mock.calls).toEqual([
      ['asp_take_map_call', { p_service: 'geocoding' }],
      ['asp_take_map_call', { p_service: 'routes' }],
    ]);
  });

  it('never reaches Google once the allowance is used up, or when it cannot be checked', async () => {
    await expect(allowing(false).service.distance(point, point)).rejects.toThrow(MapLimitError);
    const broken = allowing(null, new Error('database down')).service;
    await expect(broken.geocode('1 Test Street')).rejects.toThrow('database down');
    expect(google.distance).not.toHaveBeenCalled();
    expect(google.geocode).not.toHaveBeenCalled();
  });

  it('treats a refusal for too many requests as the limit', async () => {
    const original = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 429 }) as jest.Mock;
    await expect(new GoogleDistanceService('test-key').geocode('1 Test Street')).rejects.toThrow(
      MapLimitError
    );
    global.fetch = original;
  });
});
