import type { DayOfWeek as Weekday } from '@/asp/_lib/engine/types';
import { checkVanDay, type Drive, type Margins, type Trip, type Visit } from './timetable';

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
  /** Already picked up from: no minimum to start. */
  served: boolean;
  /** Dismissal per weekday, minutes after midnight; missing = not known. */
  ready: Partial<Record<Weekday, number>>;
}

export interface Setup {
  /** Each weekday's representative trips; a weekday without any route is absent. */
  days: Partial<Record<Weekday, Trip[]>>;
  drive: Drive;
  margins: Margins;
  minimum: number;
}

export interface Seat {
  child: string;
  day: Weekday;
  trip: string;
}

interface Move {
  place: string;
  day: Weekday;
  trip: Trip;
  visits: Visit[];
  children: Child[];
  added: number;
}

type Days = Partial<Record<Weekday, Trip[]>>;

/** The children a trip can take, oldest lead first: a booster seat for those who need one. */
function fitting(open: Child[], trip: Trip): Child[] {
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

interface Context {
  setup: Setup;
  children: Child[];
  /** Drive times a check needed but didn't have, as "from>to". */
  unknown: Set<string>;
}

/** Where the van's trips are back at the gym with `trip` changed, or null when the day fails. */
function tryTrip(on: { trips: Trip[]; trip: Trip }, visits: Visit[], context: Context) {
  const van = on.trips
    .filter((other) => other.vehicleId === on.trip.vehicleId)
    .map((other) => (other.id === on.trip.id ? { ...other, visits } : other));
  const check = checkVanDay(van, context.setup.drive, context.setup.margins);
  if (!check.ok) {
    if (check.reason === 'unknown') {
      for (const [from, to] of check.missing) {
        context.unknown.add(`${from}>${to}`);
      }
    }
    return null;
  }
  return check.back.reduce((sum, back) => sum + back, 0);
}

function movesOnTrip(
  on: { trips: Trip[]; trip: Trip },
  open: Child[],
  ready: number,
  context: Context
) {
  const { trip } = on;
  const children = fitting(open, trip);
  if (children.length === 0) {
    return [];
  }
  const visit = {
    place: children[0]?.place ?? '',
    ready,
    earliest: ready,
    children: children.length,
    boosters: children.filter((child) => child.booster).length,
  };
  const before = tryTrip(on, trip.visits, context) ?? 0;
  // Join any visit the trip already makes to that school; else try it at every position.
  const joins = trip.visits.flatMap((stop, index) => (stop.place === visit.place ? [index] : []));
  const positions =
    joins.length > 0 ? joins : Array.from({ length: trip.visits.length + 1 }, (_, i) => i);
  return positions.flatMap((at) => {
    const visits = withChildren(trip, visit, at);
    const after = tryTrip(on, visits, context);
    return after === null ? [] : [{ trip, visits, children, added: after - before }];
  });
}

const better = (
  a: { children: Child[]; added: number },
  b: { children: Child[]; added: number }
) =>
  a.children.length === b.children.length
    ? a.added < b.added
    : a.children.length > b.children.length;

/** The single best way to seat some of a place's open children on one weekday. */
function bestMove(place: Place, day: Weekday, at: { days: Days; open: Child[] }, context: Context) {
  const trips = at.days[day];
  const ready = place.ready[day];
  const wanting = at.open.filter((child) => child.days.includes(day));
  if (!trips || ready === undefined || wanting.length === 0) {
    return null;
  }
  let best: Move | null = null;
  for (const trip of trips) {
    for (const move of movesOnTrip({ trips, trip }, wanting, ready, context)) {
      if (!best || better(move, best)) {
        best = { ...move, place: place.key, day };
      }
    }
  }
  return best;
}

/** A copy of the days with a move applied. */
function applied(days: Days, move: Move): Days {
  return {
    ...days,
    [move.day]: (days[move.day] ?? []).map((trip) =>
      trip.id === move.trip.id ? { ...trip, visits: move.visits } : trip
    ),
  };
}

const seatsOf = (move: Move): Seat[] =>
  move.children.map((child) => ({ child: child.id, day: move.day, trip: move.trip.id }));

/** A place's open children: not yet seated on that day (or on any day, without one). */
function openChildren(context: Context, place: string, seats: Seat[], day?: Weekday) {
  return context.children.filter(
    (child) =>
      child.place === place &&
      !seats.some((seat) => seat.child === child.id && (day === undefined || seat.day === day))
  );
}

/** The best single move for a place across its weekdays. */
function bestAcrossDays(place: Place, state: { days: Days; seats: Seat[] }, context: Context) {
  let best: Move | null = null;
  for (const day of Object.keys(place.ready) as Weekday[]) {
    const open = openChildren(context, place.key, state.seats, day);
    const move = bestMove(place, day, { days: state.days, open }, context);
    if (move && (!best || better(move, best))) {
      best = move;
    }
  }
  return best;
}

/** As many of a place's children as fit, move by move, on a copy of the days. */
function bundle(place: Place, state: { days: Days; seats: Seat[] }, context: Context) {
  let copy = { days: state.days, seats: [...state.seats] };
  const moves: Move[] = [];
  for (
    let move = bestAcrossDays(place, copy, context);
    move;
    move = bestAcrossDays(place, copy, context)
  ) {
    moves.push(move);
    copy = { days: applied(copy.days, move), seats: [...copy.seats, ...seatsOf(move)] };
  }
  return moves;
}

interface Candidate {
  moves: Move[];
  seated: number;
  order: number;
}

function candidateFor(
  place: Place,
  state: { days: Days; seats: Seat[] },
  context: Context
): Candidate | null {
  const order = Math.min(...openChildren(context, place.key, state.seats).map((c) => c.order));
  const placeOf = (seat: Seat) => context.children.find((c) => c.id === seat.child)?.place;
  if (place.served || state.seats.some((seat) => placeOf(seat) === place.key)) {
    const move = bestAcrossDays(place, state, context);
    return move ? { moves: [move], seated: move.children.length, order } : null;
  }
  // A school not served yet starts only with enough distinct children, all at once; with fewer
  // waiting than that it can't start, so it isn't measured (no drive times spent on it).
  const waiting = openChildren(context, place.key, state.seats).length;
  if (waiting < context.setup.minimum) {
    return null;
  }
  const moves = bundle(place, state, context);
  const distinct = new Set(moves.flatMap((move) => move.children.map((child) => child.id))).size;
  return distinct >= context.setup.minimum ? { moves, seated: distinct, order } : null;
}

const outranks = (a: Candidate, b: Candidate | null) =>
  !b || a.seated > b.seated || (a.seated === b.seated && a.order < b.order);

/**
 * Seats waitlisted children on the representative routes, greedily: each round commits the move (or,
 * for a school not served yet, the bundle reaching the minimum) that seats the most children, oldest
 * lead first on ties, until nothing more fits. A good plan, not a guaranteed best one.
 */
export function allocate(children: Child[], places: Place[], setup: Setup) {
  const context: Context = { setup, children, unknown: new Set() };
  let state = { days: setup.days, seats: [] as Seat[] };
  for (;;) {
    let best: Candidate | null = null;
    for (const place of places) {
      const candidate = candidateFor(place, state, context);
      if (candidate && outranks(candidate, best)) {
        best = candidate;
      }
    }
    if (!best) {
      break;
    }
    for (const move of best.moves) {
      state = { days: applied(state.days, move), seats: [...state.seats, ...seatsOf(move)] };
    }
  }
  return {
    seats: state.seats,
    days: state.days,
    unknown: [...context.unknown].map((pair) => pair.split('>') as [string, string]),
  };
}
