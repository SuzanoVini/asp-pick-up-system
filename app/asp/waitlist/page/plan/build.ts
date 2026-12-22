import type { DayOfWeek as Weekday } from '@/asp/_lib/engine/types';
import { buildCacheKey } from '@/asp/_lib/services/distance/cache';
import { ageOn, weekdayOf } from '@/asp/_lib/utils/dates';
import { type Drive, GYM, type Trip, type Visit } from './timetable';
import type { Child, Place } from './trips';

/** 15:05 or 15:05:00 as minutes after midnight; null when blank. */
export function toMinutes(time: string | null | undefined): number | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(time ?? '');
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export interface SchoolRow {
  id: string;
  name: string;
  address: string | null;
  status: string;
  lat: number | null;
  lng: number | null;
  standard_dismissal_time: string | null;
  weekday_dismissal_times: unknown;
}

export interface ProspectRow {
  id: string;
  name: string;
  address: string;
  lat: number | null;
  lng: number | null;
  dismissal_time: string;
}

export interface PlanRow {
  plan_date: string;
  asp_routes: {
    id: string;
    vehicle_id: string | null;
    run_number: number;
    asp_route_stops: {
      school_id: string;
      order_index: number;
      dismissal_time_snapshot: string | null;
      needs_booster: boolean | null;
    }[];
  }[];
}

export interface VanRow {
  id: string;
  name: string;
  is_automatic: boolean;
  kids_seats: number;
  booster_seats: number;
  is_walking: boolean;
}

/** A school's dismissal on a weekday: its weekday time, else its usual one. */
export function schoolReady(school: SchoolRow, day: Weekday): number | null {
  const weekday = (school.weekday_dismissal_times ?? {}) as Partial<Record<Weekday, string>>;
  return toMinutes(weekday[day]) ?? toMinutes(school.standard_dismissal_time);
}

/** A trip's children as visits: children of one school next to each other are one stop. */
function visitsOf(
  stops: PlanRow['asp_routes'][number]['asp_route_stops'],
  fallback: (school: string) => number | null
) {
  const visits: Visit[] = [];
  for (const stop of [...stops].sort((a, b) => a.order_index - b.order_index)) {
    const ready = toMinutes(stop.dismissal_time_snapshot) ?? fallback(stop.school_id) ?? 0;
    const booster = stop.needs_booster ? 1 : 0;
    const last = visits.at(-1);
    if (last?.place === stop.school_id) {
      last.ready = Math.max(last.ready, ready);
      last.earliest = Math.min(last.earliest, ready);
      last.children += 1;
      last.boosters += booster;
    } else {
      visits.push({
        place: stop.school_id,
        ready,
        earliest: ready,
        children: 1,
        boosters: booster,
      });
    }
  }
  return visits;
}

/** A van every day starts with but that drives no trip that day: free for the whole afternoon. */
function freeVans(trips: Trip[], vans: VanRow[], day: Weekday): Trip[] {
  return vans
    .filter((van) => van.is_automatic && !van.is_walking)
    .filter((van) => !trips.some((trip) => trip.vehicleId === van.id))
    .map((van) => ({
      id: `free:${van.id}:${day}`,
      vehicleId: van.id,
      run: 1,
      seats: van.kids_seats,
      boosterSeats: van.booster_seats,
      visits: [],
    }));
}

/**
 * Each weekday's representative trips: the most recent plan for that weekday that has trips (the
 * plan a new day copies). Walking groups and trips without a van are left out.
 */
export function representativeDays(plans: PlanRow[], vans: VanRow[], schools: SchoolRow[]) {
  const days: Partial<Record<Weekday, Trip[]>> = {};
  const dates: Partial<Record<Weekday, string>> = {};
  const byDate = [...plans].sort((a, b) => b.plan_date.localeCompare(a.plan_date));
  for (const plan of byDate) {
    const day = weekdayOf(plan.plan_date);
    if (!day || days[day] || plan.asp_routes.length === 0) {
      // A weekday whose plans have no trips yet still has its free vans (added below).
      if (day && !days[day] && !dates[day]) {
        dates[day] = plan.plan_date;
      }
      continue;
    }
    const fallback = (id: string) => {
      const school = schools.find((s) => s.id === id);
      return school ? schoolReady(school, day) : null;
    };
    days[day] = plan.asp_routes.flatMap((route) => {
      const van = vans.find((v) => v.id === route.vehicle_id);
      return van && !van.is_walking
        ? [
            {
              id: route.id,
              vehicleId: van.id,
              run: route.run_number,
              seats: van.kids_seats,
              boosterSeats: van.booster_seats,
              visits: visitsOf(route.asp_route_stops, fallback),
            },
          ]
        : [];
    });
    days[day].push(...freeVans(days[day], vans, day));
    dates[day] = plan.plan_date;
  }
  for (const day of Object.keys(dates) as Weekday[]) {
    days[day] ??= freeVans([], vans, day);
  }
  return { days, dates };
}

export interface CacheRow {
  origin_lat_lng: string;
  destination_lat_lng: string;
  duration_min: number;
}

export type Coordinates = Map<string, { lat: number; lng: number }>;

/** Drive minutes from the saved lookups, padded for traffic; null when not looked up yet. */
export function driveFrom(
  cache: CacheRow[],
  coordinates: Coordinates,
  paddingPercent: number
): Drive {
  const saved = new Map(
    cache.map((row) => [
      `${row.origin_lat_lng}>${row.destination_lat_lng}`,
      Number(row.duration_min),
    ])
  );
  return (from, to) => {
    const a = coordinates.get(from);
    const b = coordinates.get(to);
    if (!(a && b)) {
      return null;
    }
    const key = buildCacheKey('google_maps', a, b, 'driving');
    if (key.originLatLng === key.destinationLatLng) {
      return 0;
    }
    const minutes = saved.get(`${key.originLatLng}>${key.destinationLatLng}`);
    return minutes === undefined ? null : minutes * (1 + paddingPercent / 100);
  };
}

export interface EntryRow {
  id: string;
  status: string;
  waitlisted_on: string;
  created_at: string;
  school_id: string | null;
  prospect_id: string | null;
  date_of_birth: string | null;
  intended_days: string[] | null;
  offered_on: string | null;
  /** The place an owner gave it by hand. */
  manual_position: number | null;
}

export const placeKey = (entry: { school_id: string | null; prospect_id: string | null }) =>
  entry.school_id ?? (entry.prospect_id ? `prospect:${entry.prospect_id}` : null);

/**
 * Open entries as children to seat, in queue order (families with priority first, then the oldest
 * lead); an unknown birth date is taken to need a booster seat.
 */
export function childrenOf(
  entries: EntryRow[],
  rules: { today: string; boosterAge: number; usualDays: string[]; priority?: Set<string> }
): Child[] {
  const first = (entry: EntryRow) => (rules.priority?.has(entry.id) ? 0 : 1);
  const queued = [...entries].sort(
    (a, b) =>
      first(a) - first(b) ||
      a.waitlisted_on.localeCompare(b.waitlisted_on) ||
      a.created_at.localeCompare(b.created_at)
  );
  return queued.flatMap((entry, order) => {
    const place = placeKey(entry);
    if (!place || !['waiting', 'offered'].includes(entry.status)) {
      return [];
    }
    const days = (entry.intended_days?.length ? entry.intended_days : rules.usualDays) as Weekday[];
    const boosterUnknown = !entry.date_of_birth;
    const booster = entry.date_of_birth
      ? ageOn(entry.date_of_birth, rules.today) < rules.boosterAge
      : true;
    return [{ id: entry.id, place, days, booster, boosterUnknown, order }];
  });
}

/** The places children wait for: schools (served when active) and schools not served yet. */
export function placesOf(
  children: Child[],
  schools: SchoolRow[],
  prospects: ProspectRow[]
): Place[] {
  const keys = [...new Set(children.map((child) => child.place))];
  return keys.flatMap((key) => {
    const prospect = prospects.find((p) => `prospect:${p.id}` === key);
    if (prospect) {
      const ready = toMinutes(prospect.dismissal_time);
      return [{ key, served: false, ready: everyDay(() => ready) }];
    }
    const school = schools.find((s) => s.id === key);
    return school
      ? [
          {
            key,
            served: school.status === 'active',
            ready: everyDay((day) => schoolReady(school, day)),
          },
        ]
      : [];
  });
}

function everyDay(time: (day: Weekday) => number | null) {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] as const;
  return Object.fromEntries(
    days.flatMap((day) => {
      const minutes = time(day);
      return minutes === null ? [] : [[day, minutes]];
    })
  ) as Partial<Record<Weekday, number>>;
}

/** Where the gym, every school and every school not served yet are on the map. */
export function coordinatesOf(
  gym: { lat: number | null; lng: number | null },
  schools: SchoolRow[],
  prospects: ProspectRow[]
): Coordinates {
  const all: [string, { lat: number | null; lng: number | null }][] = [
    [GYM, gym],
    ...schools.map((s): [string, SchoolRow] => [s.id, s]),
    ...prospects.map((p): [string, ProspectRow] => [`prospect:${p.id}`, p]),
  ];
  return new Map(
    all.flatMap(([key, at]) =>
      at.lat === null || at.lng === null
        ? []
        : [[key, { lat: Number(at.lat), lng: Number(at.lng) }]]
    )
  );
}

/** "Van 2, trip 1" for each trip, or "Van 3 (free all day)" for a van with no trip yet. */
export function tripNames(days: Partial<Record<Weekday, Trip[]>>, vans: VanRow[]) {
  const names: Record<string, string> = {};
  for (const trip of Object.values(days).flat()) {
    const van = vans.find((v) => v.id === trip.vehicleId)?.name ?? 'Van';
    names[trip.id] = trip.id.startsWith('free:')
      ? `${van} (free all day)`
      : `${van}, trip ${trip.run}`;
  }
  return names;
}
