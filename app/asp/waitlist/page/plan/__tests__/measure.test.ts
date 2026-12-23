import type { Db } from '@/asp/_lib/supabase/db';

const maps = { geocode: jest.fn(), distance: jest.fn() };
jest.mock('@/asp/_lib/services/distance', () => {
  class MapLimitError extends Error {}
  return { hasMapsKey: () => true, createDistanceService: () => maps, MapLimitError };
});
jest.mock('@/asp/_lib/supabase/schools', () => ({ updateSchool: jest.fn() }));
jest.mock('@/asp/_lib/supabase/settings', () => ({ saveSettings: jest.fn() }));
jest.mock('@/asp/_lib/supabase/waitlist-plan', () => ({
  locateProspect: jest.fn(() => Promise.resolve()),
  saveDriveTime: jest.fn(() => Promise.resolve()),
}));
jest.mock('../load-plan', () => ({ loadPlanInputs: jest.fn(), planFrom: jest.fn() }));

import { MapLimitError } from '@/asp/_lib/services/distance';
import { updateSchool } from '@/asp/_lib/supabase/schools';
import { saveSettings } from '@/asp/_lib/supabase/settings';
import { locateProspect } from '@/asp/_lib/supabase/waitlist-plan';
import { loadPlanInputs, planFrom } from '../load-plan';
import { measureDrives, usefulFirst } from '../measure';

const LEGS = Array.from({ length: 12 }, (_, i): [string, string] => ['gym', `s${i}`]);
const here = { lat: 49.1, lng: -123.1 };
const nowhere = { lat: null, lng: null };

function inputs(limit: number) {
  return {
    settings: { rangeCheckLookups: limit, routeOriginAddress: '1 Gym Street' },
    gym: nowhere,
    entries: [{ status: 'waiting', school_id: 'used' }],
    schools: [
      { id: 'used', address: '1 Test Street', ...nowhere },
      { id: 'unused', address: '2 Test Street', ...nowhere },
    ],
    prospects: [{ id: 'p1', address: '3 Test Street', ...nowhere }],
    plans: [],
    enrolled: [],
    cache: [],
  };
}

describe('measureDrives', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    maps.geocode.mockReset().mockResolvedValue(here);
    maps.distance.mockReset().mockResolvedValue({ km: 1, minutes: 2 });
    // Every drive time saved is one fewer to look up.
    (planFrom as jest.Mock).mockImplementation(({ cache }: { cache: unknown[] }) => ({
      plan: {
        missing: LEGS.slice(cache.length),
        unlocated: [],
      },
      coordinates: new Map(['gym', ...LEGS.map(([, to]) => to)].map((key) => [key, here])),
    }));
  });

  it('places the gym and the schools in use, then looks up to the limit of one click', async () => {
    (loadPlanInputs as jest.Mock).mockResolvedValue(inputs(7));
    const { measured } = await measureDrives({} as Db);
    expect(saveSettings).toHaveBeenCalled();
    expect(updateSchool).toHaveBeenCalledTimes(1);
    expect(updateSchool).toHaveBeenCalledWith({}, 'used', here);
    expect(locateProspect).toHaveBeenCalledWith({}, 'p1', here);
    expect(maps.distance).toHaveBeenCalledTimes(7);
    expect(measured).toMatchObject({ looked: 7, failed: 0, left: 5, limited: false });
  });

  it('stops for the day when the allowance runs out', async () => {
    (loadPlanInputs as jest.Mock).mockResolvedValue(inputs(30));
    maps.distance.mockRejectedValue(new MapLimitError());
    const { measured } = await measureDrives({} as Db);
    // One batch at most, never the rest.
    expect(maps.distance.mock.calls.length).toBeLessThanOrEqual(5);
    expect(measured).toMatchObject({ looked: 0, limited: true });
  });

  it('does not take a request that failed for a place no road reaches', async () => {
    (loadPlanInputs as jest.Mock).mockResolvedValue(inputs(30));
    maps.distance.mockRejectedValue(new Error('timeout'));
    const { measured } = await measureDrives({} as Db);
    expect(maps.distance).toHaveBeenCalledTimes(5);
    expect(measured).toMatchObject({ looked: 0, failed: 0, left: 12, unanswered: true });
  });

  it('asks for nothing more in a click once Google cannot be reached', async () => {
    (loadPlanInputs as jest.Mock).mockResolvedValue(inputs(30));
    maps.geocode.mockRejectedValue(new DOMException('slow', 'TimeoutError'));
    const { measured } = await measureDrives({} as Db);
    expect(maps.geocode).toHaveBeenCalledTimes(1);
    expect(maps.distance).not.toHaveBeenCalled();
    expect(measured).toMatchObject({ looked: 0, left: 12, unanswered: true });
  });

  it('asks for a drive time that fails only once a click', async () => {
    (loadPlanInputs as jest.Mock).mockResolvedValue(inputs(30));
    maps.distance.mockResolvedValue(null);
    const { measured } = await measureDrives({} as Db);
    expect(maps.distance).toHaveBeenCalledTimes(12);
    expect(measured).toMatchObject({ looked: 0, failed: 12, left: 0 });
  });
});

describe('usefulFirst', () => {
  const missing: [string, string][] = [
    ['a', 'b'],
    ['gym', 'a'],
    ['b', 'c'],
    ['c', 'gym'],
  ];

  it("asks for the gym's drive times first, or the asked school's before anything", () => {
    const fresh = { tried: new Set<string>(), failed: [] };
    expect(usefulFirst(missing, fresh)[0]).toEqual(['gym', 'a']);
    expect(usefulFirst(missing, { ...fresh, asked: 'b' })[0]).toEqual(['a', 'b']);
  });

  it('goes on with the others when one school cannot be reached', () => {
    const so = { tried: new Set(['gym>a', 'c>gym']), failed: [['gym', 'a']] as [string, string][] };
    expect(usefulFirst(missing, so)).toEqual([['b', 'c']]);
  });
});
