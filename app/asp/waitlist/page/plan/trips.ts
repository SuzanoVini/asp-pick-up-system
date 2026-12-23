import type { DayOfWeek as Weekday } from '@/asp/_lib/engine/types';
import {
  checkVanDay,
  type DayCheck,
  type Drive,
  type Margins,
  type Standing,
  type Trip,
  type Visit,
} from './timetable';

/** A waitlisted child: one waitlist entry. */
export interface Child {
  id: string;
  place: string;
  days: Weekday[];
  booster: boolean;
  /** No birth date: taken to need a booster seat, which may be wrong. */
  boosterUnknown?: boolean;
  /** Queue order: lower is an older lead. */
  order: number;
}

export interface Place {
  key: string;
  /** On the current routes: no minimum to start. */
  served: boolean;
  /** Children already enrolled from it, who count towards the minimum. */
  enrolled: number;
  /** The owner decided not to go there. */
  stopped?: boolean;
  /** Dismissal per weekday, minutes after midnight; missing = not known. */
  ready: Partial<Record<Weekday, number>>;
}

export interface Setup {
  /** Each weekday's trips as they run now; a weekday without any route is absent. */
  days: Partial<Record<Weekday, Trip[]>>;
  drive: Drive;
  margins: Margins;
  minimum: number;
  /** Children already offered a place, oldest offer first: their seats are as good as taken. */
  offered?: string[];
  /** Children moved up by hand, who choose their seats before the rest, in this order. */
  first?: string[];
}

export interface Seat {
  child: string;
  day: Weekday;
  trip: string;
  /** Minutes the van is out for longer because of the stop these children were seated with. */
  extra: number;
  /** On a van that stays at the gym today, so it takes one more driver. */
  extraVan: boolean;
}

export type Days = Partial<Record<Weekday, Trip[]>>;

export interface State {
  days: Days;
  seats: Seat[];
}

/** The children a trip can take, oldest lead first: a booster seat for those who need one. */
export function fitting(open: Child[], trip: Trip): Child[] {
  let seats = trip.seats - trip.visits.reduce((sum, visit) => sum + visit.children, 0);
  let boosters = trip.boosterSeats - trip.visits.reduce((sum, visit) => sum + visit.boosters, 0);
  const picked: Child[] = [];
  for (const child of open) {
    if (seats > 0 && (!child.booster || boosters > 0)) {
      picked.push(child);
      seats -= 1;
      boosters -= child.booster ? 1 : 0;
    }
  }
  return picked;
}

/**
 * The trip's visits with these children added: into the school's visit at `at` when it is one, or
 * as a new visit at `at`.
 */
function withChildren(trip: Trip, visit: Visit, at: number): Visit[] {
  const joined = trip.visits[at]?.place === visit.place ? at : -1;
  if (joined >= 0) {
    return trip.visits.map((stop, index) =>
      index === joined
        ? {
            ...stop,
            ready: Math.max(stop.ready, visit.ready),
            earliest: Math.min(stop.earliest, visit.earliest),
            children: stop.children + visit.children,
            boosters: stop.boosters + visit.boosters,
          }
        : stop
    );
  }
  return [...trip.visits.slice(0, at), visit, ...trip.visits.slice(at)];
}

export interface Context {
  setup: Setup;
  /** The trips as they run today, by trip id. */
  today: Map<string, Standing>;
  children: Child[];
  /** Drive times a check needed but didn't have, as "from>to". */
  unknown: Set<string>;
}

export type On = { trips: Trip[]; trip: Trip };

/** The van's whole day with `trip` changed to these visits. */
export function tryTrip(on: On, visits: Visit[], context: Context): DayCheck {
  const van = on.trips
    .filter((other) => other.vehicleId === on.trip.vehicleId)
    .map((other) => (other.id === on.trip.id ? { ...other, visits } : other));
  const check = checkVanDay(van, context.setup.drive, context.setup.margins, context.today);
  if (!check.ok && check.reason === 'unknown') {
    for (const [from, to] of check.missing) {
      context.unknown.add(`${from}>${to}`);
    }
  }
  return check;
}

export const sum = (numbers: number[]) => numbers.reduce((total, n) => total + n, 0);
/** Every way to add these children to the trip: the visits, and how the van's day turns out. */
export function tryChildren(on: On, children: Child[], ready: number, context: Context) {
  const { trip } = on;
  const visit = {
    place: children[0]?.place ?? '',
    ready,
    earliest: ready,
    children: children.length,
    boosters: children.filter((child) => child.booster).length,
  };
  // Join any visit the trip already makes to that school; else try it at every position.
  const joins = trip.visits.flatMap((stop, index) => (stop.place === visit.place ? [index] : []));
  const positions =
    joins.length > 0 ? joins : Array.from({ length: trip.visits.length + 1 }, (_, i) => i);
  return positions.map((at) => {
    const visits = withChildren(trip, visit, at);
    return { visits, check: tryTrip(on, visits, context) };
  });
}
