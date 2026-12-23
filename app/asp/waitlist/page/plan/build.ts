import type { DayOfWeek as Weekday } from '@/asp/_lib/engine/types';
import { buildCacheKey } from '@/asp/_lib/services/distance/cache';
import { ageOn } from '@/asp/_lib/utils/dates';
import { type Drive, GYM, type Trip } from './timetable';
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
  /** Whether the owner decided to go on or stop going there in the planned year. */
  service?: 'automatic' | 'keep' | 'stop';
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
      student_id: string;
      school_id: string;
      order_index: number;
      dismissal_time_snapshot: string | null;
    }[];
  }[];
}

/** A child enrolled for pickup, with the weekdays they come. */
export interface EnrolledRow {
  student_id: string;
  school_id: string;
  end_date: string | null;
  contract_days: string[];
  /** Days they only need the ride home: no seat on the way from school. */
  drop_off_days: string[];
  date_of_birth: string | null;
  dismissal_time: string | null;
}

export interface VanRow {
  id: string;
  name: string;
  is_automatic: boolean;
  kids_seats: number;
  booster_seats: number;
  is_walking: boolean;
}

/** A school's own time for a weekday, when it has one. */
export function specialTime(school: SchoolRow | undefined, day: Weekday): number | null {
  const weekday = (school?.weekday_dismissal_times ?? {}) as Partial<Record<Weekday, string>>;
  return toMinutes(weekday[day]);
}

/** A school's dismissal on a weekday: its weekday time, else its usual one. */
export function schoolReady(school: SchoolRow, day: Weekday): number | null {
  return specialTime(school, day) ?? toMinutes(school.standard_dismissal_time);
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
  /** Offered only these of the days asked for. */
  offered_days?: string[] | null;
  student_id?: string | null;
  /** Set on an enrolled child's request for more days or another school. */
  wanted_days?: string[] | null;
  /** The place an owner gave it by hand. */
  manual_position: number | null;
}

export const placeKey = (entry: { school_id: string | null; prospect_id: string | null }) =>
  entry.school_id ?? (entry.prospect_id ? `prospect:${entry.prospect_id}` : null);

/** The days a family's answer is about: those offered, else those asked for. */
export const daysAsked = (
  entry: Pick<EntryRow, 'status' | 'offered_days' | 'intended_days'>,
  usual: string[]
) =>
  ((entry.status === 'offered' && entry.offered_days) ||
    (entry.intended_days?.length ? entry.intended_days : usual)) as Weekday[];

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
    const days = daysAsked(entry, rules.usualDays);
    const boosterUnknown = !entry.date_of_birth;
    const booster = entry.date_of_birth
      ? ageOn(entry.date_of_birth, rules.today) < rules.boosterAge
      : true;
    return [{ id: entry.id, place, days, booster, boosterUnknown, order }];
  });
}

/** The places children wait for. One is served while it is on the current routes. */
export function placesOf(
  children: Child[],
  schools: SchoolRow[],
  prospects: ProspectRow[],
  now: { served: Set<string>; enrolled: EnrolledRow[] }
): Place[] {
  const keys = [...new Set(children.map((child) => child.place))];
  return keys.flatMap((key): Place[] => {
    const prospect = prospects.find((p) => `prospect:${p.id}` === key);
    if (prospect) {
      const ready = toMinutes(prospect.dismissal_time);
      return [{ key, served: false, enrolled: 0, ready: everyDay(() => ready) }];
    }
    const school = schools.find((s) => s.id === key);
    return school
      ? [
          {
            key,
            served: now.served.has(key),
            enrolled: new Set(
              now.enrolled.filter((c) => c.school_id === key).map((c) => c.student_id)
            ).size,
            stopped: school.service === 'stop',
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

/** "Van 2, trip 1" for each trip, or "Van 3 (extra van)" for one that stays at the gym that day. */
export function tripNames(days: Partial<Record<Weekday, Trip[]>>, vans: VanRow[]) {
  const names: Record<string, string> = {};
  for (const trip of Object.values(days).flat()) {
    const van = vans.find((v) => v.id === trip.vehicleId)?.name ?? 'Van';
    names[trip.id] = trip.idle ? `${van} (extra van)` : `${van}, trip ${trip.run}`;
  }
  return names;
}
