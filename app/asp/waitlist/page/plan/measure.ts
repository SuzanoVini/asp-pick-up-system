import { logger } from '@/asp/_lib/logger';
import { createDistanceService, hasMapsKey, MapLimitError } from '@/asp/_lib/services/distance';
import { buildCacheKey } from '@/asp/_lib/services/distance/cache';
import type { Db } from '@/asp/_lib/supabase/db';
import { updateSchool } from '@/asp/_lib/supabase/schools';
import { saveSettings } from '@/asp/_lib/supabase/settings';
import { locateProspect, saveDriveTime } from '@/asp/_lib/supabase/waitlist-plan';
import { type CacheRow, placeKey } from './build';
import { type Lead, loadPlanInputs, type PlanInputs, planFrom } from './load-plan';
import { GYM } from './timetable';

type Maps = ReturnType<typeof createDistanceService>;
type At = { lat: number; lng: number };

/** What a round of lookups did, for the message shown after it. */
export interface Measured {
  looked: number;
  /** Drive times Google has no route for. */
  failed: number;
  /** Google couldn't be reached or refused a request: worth trying again. */
  unanswered: boolean;
  /** Still worth looking up: the click's or the day's limit came first. */
  left: number;
  /** Schools still not on the map. */
  unplaced: number;
  /** The day's Google allowance ran out. */
  limited: boolean;
  /** No Google Maps key: nothing can be looked up. */
  noKey: boolean;
}

interface Run {
  supabase: Db;
  maps: Maps;
  inputs: PlanInputs;
  limited: boolean;
  unanswered: boolean;
  /** Google can't be reached at all: nothing more is asked in this click. */
  down: boolean;
}

/** One Google request: null when it found nothing, undefined when there was no answer. */
async function ask<T>(run: Run, request: () => Promise<T | null>): Promise<T | null | undefined> {
  if (run.limited || run.down) {
    return undefined;
  }
  try {
    return await request();
  } catch (error) {
    if (error instanceof MapLimitError) {
      run.limited = true;
    } else {
      run.unanswered = true;
      // A timeout or no connection, not one refused request (a plain Error from the service).
      run.down = !(error instanceof Error) || error.name !== 'Error';
      logger.error('A Google Maps lookup failed', error);
    }
    return undefined;
  }
}

const unplaced = (row: { lat: number | null; lng: number | null }) =>
  row.lat === null || row.lng === null;

/** The gym, and the schools the plan drives to, whose address was never found on the map. */
async function placeMissing(run: Run) {
  const { supabase, maps, inputs } = run;
  const { routeOriginAddress } = inputs.settings;
  if (unplaced(inputs.gym) && routeOriginAddress) {
    const at = await ask(run, () => maps.geocode(routeOriginAddress));
    if (at) {
      await saveSettings(supabase, { route_origin_lat: at.lat, route_origin_lng: at.lng });
      inputs.gym = at;
    }
  }
  const used = new Set([
    ...inputs.entries
      .filter((entry) => ['waiting', 'offered'].includes(entry.status))
      .map((entry) => entry.school_id),
    ...inputs.plans.flatMap((plan) =>
      plan.asp_routes.flatMap((route) => route.asp_route_stops.map((stop) => stop.school_id))
    ),
  ]);
  for (const school of inputs.schools.filter((s) => unplaced(s) && used.has(s.id))) {
    const { address } = school;
    const at = address ? await ask(run, () => maps.geocode(address)) : null;
    if (at) {
      await updateSchool(supabase, school.id, at);
      Object.assign(school, at);
    }
  }
  for (const prospect of inputs.prospects.filter(unplaced)) {
    const at = await ask(run, () => maps.geocode(prospect.address));
    if (at) {
      await locateProspect(supabase, prospect.id, at);
      Object.assign(prospect, at);
    }
  }
}

/** One drive time looked up and saved. One that couldn't be saved is still used for this answer. */
async function lookUpLeg(run: Run, from: At, to: At): Promise<CacheRow | null | undefined> {
  const leg = await ask(run, () => run.maps.distance(from, to));
  if (!leg) {
    return leg;
  }
  const { originLatLng, destinationLatLng } = buildCacheKey('google_maps', from, to, 'driving');
  await saveDriveTime(run.supabase, {
    origin: originLatLng,
    destination: destinationLatLng,
    km: leg.km,
    minutes: leg.minutes,
  }).catch((error: unknown) => logger.error('Could not save a drive time', error));
  return {
    origin_lat_lng: originLatLng,
    destination_lat_lng: destinationLatLng,
    duration_min: leg.minutes,
  };
}

type Leg = [string, string];

/**
 * The missing drive times worth looking up, the most useful first: the asked school's, then those
 * from and to the gym alone while any is missing, since a school too far from the gym needs no
 * others. A school Google finds no way to or from the gym can't be measured, so the rest of its
 * drive times aren't asked for.
 */
export function usefulFirst(
  missing: Leg[],
  so: { tried: Set<string>; failed: Leg[]; asked?: string | null | undefined }
): Leg[] {
  const unreachable = new Set(so.failed.filter((leg) => leg.includes(GYM)).flat());
  unreachable.delete(GYM);
  const open = missing.filter(
    (leg) => !so.tried.has(leg.join('>')) && !leg.some((place) => unreachable.has(place))
  );
  const rank = (leg: Leg) =>
    (so.asked && leg.includes(so.asked) ? 0 : 2) + (leg.includes(GYM) ? 0 : 1);
  return open.sort((a, b) => rank(a) - rank(b));
}

const AT_ONCE = 5;

/** Looks up missing drive times batch by batch, planning again after each, and counts them. */
async function lookUpMissing(run: Run, lead: Lead | undefined) {
  const { inputs } = run;
  const limit = inputs.settings.rangeCheckLookups;
  const tried = new Set<string>();
  const failed: Leg[] = [];
  const asked = lead && placeKey(lead.entry);
  let looked = 0;
  for (;;) {
    const { plan, coordinates } = planFrom(inputs, lead);
    const wanted = usefulFirst(plan.missing, { tried, failed, asked });
    // Gym legs on their own first: what they show may make the others needless.
    const [best] = wanted;
    const alike = wanted.filter((leg) => leg.includes(GYM) === best?.includes(GYM));
    const batch = alike.slice(0, Math.min(AT_ONCE, limit - tried.size));
    const unanswered = tried.size - looked - failed.length;
    // Google not answering ends the click: a whole list of timeouts would take minutes.
    const over = unanswered > 0 || run.limited || run.down || !hasMapsKey();
    if (batch.length === 0 || over) {
      return { plan, looked, failed: failed.length, left: wanted.length + unanswered };
    }
    const found = await Promise.all(
      batch.map(async (leg) => {
        tried.add(leg.join('>'));
        const [from, to] = leg.map((place) => coordinates.get(place)) as [At, At];
        const row = await lookUpLeg(run, from, to);
        if (row === null) {
          failed.push(leg);
        }
        return row;
      })
    );
    const rows = found.filter((row) => row != null);
    looked += rows.length;
    inputs.cache = [...inputs.cache, ...rows];
  }
}

/**
 * Looks up the drive times the plan is missing, the most useful first, until none is missing or the
 * click's or the day's limit is reached. The plan returned has them counted in.
 */
export async function measureDrives(supabase: Db, lead?: Lead) {
  const inputs = await loadPlanInputs(supabase);
  const maps = createDistanceService(supabase);
  const run: Run = { supabase, maps, inputs, limited: false, unanswered: false, down: false };
  if (hasMapsKey()) {
    await placeMissing(run);
  }
  const { plan, looked, failed, left } = await lookUpMissing(run, lead);
  const measured: Measured = {
    looked,
    failed,
    left,
    unplaced: plan.unlocated.length,
    limited: run.limited,
    unanswered: run.unanswered,
    noKey: !hasMapsKey(),
  };
  return { plan, inputs, measured };
}
