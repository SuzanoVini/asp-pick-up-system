import type { DayOfWeek as Weekday } from '@/asp/_lib/engine/types';
import { allocate } from './allocate';
import {
  type CacheRow,
  childrenOf,
  coordinatesOf,
  driveFrom,
  type EntryRow,
  type PlanRow,
  type ProspectRow,
  placesOf,
  representativeDays,
  type SchoolRow,
  toMinutes,
  tripNames,
  type VanRow,
} from './build';
import { lookupsFirst, summarize } from './summary';

export interface PlanRules {
  today: string;
  boosterAge: number;
  usualDays: string[];
  newSchoolMinimum: number;
  classStart: string;
  readyMinutes: number;
  loadMinutesPerStop: number;
  turnaroundMinutes: number;
  maxWaitMinutes: number;
  trafficPaddingPercent: number;
  rangeCheckLookups: number;
  gym: { lat: number | null; lng: number | null };
  /** Entries that go ahead in their school's queue (siblings first, when that is the setting). */
  priority?: Set<string>;
}

export interface PlanRows {
  entries: EntryRow[];
  schools: SchoolRow[];
  prospects: ProspectRow[];
  plans: PlanRow[];
  vans: VanRow[];
  cache: CacheRow[];
}

/**
 * The waitlist's seating plan: which waiting children fit on which weekday's route, school by
 * school, with reasons for the rest and the drive times still to look up.
 */
export function planSchools(rows: PlanRows, rules: PlanRules) {
  const coordinates = coordinatesOf(rules.gym, rows.schools, rows.prospects);
  const { days, dates } = representativeDays(rows.plans, rows.vans, rows.schools);
  const children = childrenOf(rows.entries, rules);
  const places = placesOf(children, rows.schools, rows.prospects);
  const result = allocate(children, places, {
    days,
    drive: driveFrom(rows.cache, coordinates, rules.trafficPaddingPercent),
    margins: {
      classStart: toMinutes(rules.classStart) ?? 945,
      readyMinutes: rules.readyMinutes,
      loadMinutesPerStop: rules.loadMinutesPerStop,
      turnaroundMinutes: rules.turnaroundMinutes,
      maxWaitMinutes: rules.maxWaitMinutes,
    },
    minimum: rules.newSchoolMinimum,
  });
  const schools = summarize(children, places, result.seats, {
    minimum: rules.newSchoolMinimum,
    located: new Set(coordinates.keys()),
    routeDays: Object.keys(days) as Weekday[],
    unknown: result.unknown,
  }).sort((a, b) => b.seatedCount - a.seatedCount || b.demand - a.demand);
  // Only a leg between two places on the map can be looked up; the rest wait for an address.
  const measurable = result.unknown.filter(
    ([from, to]) => coordinates.has(from) && coordinates.has(to)
  );
  const seatedDays: Record<string, Weekday[]> = {};
  for (const seat of result.seats) {
    seatedDays[seat.child] = [...(seatedDays[seat.child] ?? []), seat.day];
  }
  return {
    schools,
    seatedDays,
    routeDates: dates,
    trips: tripNames(days, rows.vans),
    gymLocated: coordinates.has('gym'),
    lookups: lookupsFirst(measurable, rules.rangeCheckLookups),
    lookupsLeft: measurable.length,
  };
}

export type SchoolsPlan = ReturnType<typeof planSchools>;
