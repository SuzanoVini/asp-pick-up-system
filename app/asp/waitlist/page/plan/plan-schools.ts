import { allocate } from './allocate';
import {
  type CacheRow,
  childrenOf,
  coordinatesOf,
  driveFrom,
  type EnrolledRow,
  type EntryRow,
  type PlanRow,
  type ProspectRow,
  placesOf,
  type SchoolRow,
  toMinutes,
  tripNames,
  type VanRow,
} from './build';
import { automaticOrder, numbered, withMoved } from './order';
import { standingWeek } from './standing';
import { summarize } from './summary';
import { GYM } from './timetable';
import type { Child } from './trips';

export interface PlanRules {
  today: string;
  boosterAge: number;
  specialTimeWins: 'school' | 'student';
  usualDays: string[];
  sheetsUntil?: string;
  newSchoolMinimum: number;
  classStart: string;
  readyMinutes: number;
  loadMinutesPerStop: number;
  turnaroundMinutes: number;
  maxWaitMinutes: number;
  trafficPaddingPercent: number;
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
  enrolled: EnrolledRow[];
}

const minutesOf = (rules: PlanRules) => ({
  classStart: toMinutes(rules.classStart) ?? 945,
  readyMinutes: rules.readyMinutes,
  loadMinutesPerStop: rules.loadMinutesPerStop,
  turnaroundMinutes: rules.turnaroundMinutes,
  maxWaitMinutes: rules.maxWaitMinutes,
});

/** Children offered a place, oldest offer first: a seat already promised isn't given away. */
const offeredFirst = (entries: EntryRow[]) =>
  entries
    .filter((entry) => entry.status === 'offered')
    .sort(
      (a, b) =>
        (a.offered_on ?? '').localeCompare(b.offered_on ?? '') ||
        a.created_at.localeCompare(b.created_at)
    )
    .map((entry) => entry.id);

/** The children with those moved up by hand first in their queue and those moved down last. */
function requeued(children: Child[], up: string[], down: Set<string>): Child[] {
  const rank = (child: Child) => {
    const ahead = up.indexOf(child.id);
    return ahead >= 0 ? ahead - up.length : down.has(child.id) ? 1 : 0;
  };
  return [...children]
    .sort((a, b) => rank(a) - rank(b) || a.order - b.order)
    .map((child, order) => ({ ...child, order }));
}

type Allocation = ReturnType<typeof allocate>;
type Seating = (
  ahead: { offered: string[]; first: string[] },
  queue: (children: Child[]) => Child[]
) => Allocation;

/**
 * Seats everyone and puts the waiting families in order. First as if nobody had been moved by hand:
 * that is what "moved up" is measured against. Then, if anyone was, again with those moved up
 * choosing first (after the offers) and those moved down last in their school.
 */
function seatInOrder(entries: EntryRow[], rules: PlanRules, seat: Seating) {
  const priority = rules.priority ?? new Set<string>();
  const inOrder = ({ fits }: Allocation) =>
    automaticOrder(entries, { fits: new Map(fits.map((f) => [f.child, f])), priority });
  const offered = offeredFirst(entries);
  // A child already enrolled who asks for more goes ahead of new families.
  const requests = entries
    .filter((entry) => entry.status === 'waiting' && entry.wanted_days)
    .map((entry) => entry.id);
  const plain = seat({ offered, first: requests }, (children) => children);
  const automatic = numbered(inOrder(plain));
  const moved = withMoved(inOrder(plain)).filter((entry) => entry.manual_position !== null);
  if (moved.length === 0) {
    return { result: plain, automatic, order: inOrder(plain), unknown: plain.unknown };
  }
  const shift = (entry: EntryRow) => (entry.manual_position ?? 0) - (automatic.get(entry.id) ?? 0);
  const up = moved.filter((entry) => shift(entry) < 0).map((entry) => entry.id);
  const down = new Set(moved.filter((entry) => shift(entry) > 0).map((entry) => entry.id));
  const result = seat({ offered, first: [...up, ...requests] }, (children) =>
    requeued(children, up, down)
  );
  return {
    result,
    automatic,
    order: withMoved(inOrder(result)),
    unknown: [...plain.unknown, ...result.unknown],
  };
}

/**
 * The waitlist's seating plan: which waiting children fit in the empty seats of the routes that run
 * today, school by school, with reasons for the rest, everyone's place in line, and the drive times
 * still to look up.
 */
export function planSchools(rows: PlanRows, rules: PlanRules) {
  const coordinates = coordinatesOf(rules.gym, rows.schools, rows.prospects);
  const { days, dates, served, unseated, assumed, over } = standingWeek(rows, rules);
  const children = childrenOf(rows.entries, rules);
  const places = placesOf(children, rows.schools, rows.prospects, {
    served,
    enrolled: rows.enrolled,
  });
  const margins = minutesOf(rules);
  const setup = {
    days,
    drive: driveFrom(rows.cache, coordinates, rules.trafficPaddingPercent),
    margins,
    minimum: rules.newSchoolMinimum,
  };
  const { result, automatic, order, unknown } = seatInOrder(rows.entries, rules, (ahead, queue) =>
    allocate(queue(children), places, { ...setup, ...ahead })
  );
  const located = new Set(coordinates.keys());
  const schools = summarize(children, places, result, {
    minimum: rules.newSchoolMinimum,
    located,
  }).sort((a, b) => b.seatedCount - a.seatedCount || b.demand - a.demand);
  // Only a leg between two places on the map can be looked up; the rest wait for an address.
  const measurable = [...new Map(unknown.map((leg) => [leg.join('>'), leg])).values()].filter(
    ([from, to]) => located.has(from) && located.has(to)
  );
  return {
    schools,
    fits: Object.fromEntries(result.fits.map((fit) => [fit.child, fit])),
    places: Object.fromEntries(numbered(order)),
    automatic: Object.fromEntries(automatic),
    /** Schools (and the gym) that can't be measured: no place on the map. */
    unlocated: places.map((place) => place.key).filter((key) => !located.has(key)),
    routeDates: dates,
    /** Schools an enrolled child is picked up from: the rest aren't served yet. */
    served: [...served],
    /** Pickups of enrolled children no route has ever taken, so their seats can't be counted. */
    unseated,
    /** Pickups of enrolled children away on the current sheet, counted on their usual van. */
    assumed,
    /** Trips with more enrolled children than seats. */
    over,
    trips: tripNames(days, rows.vans),
    /** The latest a van may be back, minutes after midnight. */
    deadline: margins.classStart - margins.readyMinutes,
    minimum: rules.newSchoolMinimum,
    gymLocated: located.has(GYM),
    /** Drive times the plan needed but doesn't have, between places that are on the map. */
    missing: measurable,
  };
}

export type SchoolsPlan = ReturnType<typeof planSchools>;
