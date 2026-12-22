import type { DayOfWeek as Weekday } from '@/asp/_lib/engine/types';
import { childFits } from './fits';
import type { DayCheck, Trip, Visit } from './timetable';
import {
  type Child,
  type Context,
  type Days,
  fitting,
  type On,
  type Place,
  type Seat,
  type Setup,
  type State,
  sum,
  tryChildren,
  tryTrip,
} from './trips';

interface Move {
  place: string;
  day: Weekday;
  trip: Trip;
  visits: Visit[];
  children: Child[];
  added: number;
  extra: number;
}

const backs = (check: DayCheck) => (check.ok ? sum(check.trips.map((trip) => trip.back)) : 0);
const outFor = (check: DayCheck) =>
  check.ok ? sum(check.trips.map((trip) => trip.back - trip.depart)) : 0;

function movesOnTrip(on: On, open: Child[], ready: number, context: Context) {
  const children = fitting(open, on.trip);
  if (children.length === 0) {
    return [];
  }
  const before = tryTrip(on, on.trip.visits, context);
  return tryChildren(on, children, ready, context).flatMap(({ visits, check }) =>
    check.ok
      ? [
          {
            trip: on.trip,
            visits,
            children,
            added: backs(check) - backs(before),
            extra: Math.max(0, outFor(check) - outFor(before)),
          },
        ]
      : []
  );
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
  move.children.map((child) => ({
    child: child.id,
    day: move.day,
    trip: move.trip.id,
    extra: move.extra,
  }));

/** A place's open children: not yet seated on that day (or on any day, without one). */
function openChildren(context: Context, place: string, seats: Seat[], day?: Weekday) {
  return context.children.filter(
    (child) =>
      child.place === place &&
      !seats.some((seat) => seat.child === child.id && (day === undefined || seat.day === day))
  );
}

const commit = (state: State, move: Move): State => ({
  days: applied(state.days, move),
  seats: [...state.seats, ...seatsOf(move)],
});

/** The best single move for a place across its weekdays. */
function bestAcrossDays(place: Place, state: State, context: Context) {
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
function bundle(place: Place, state: State, context: Context) {
  let after = state;
  const moves: Move[] = [];
  for (
    let move = bestAcrossDays(place, after, context);
    move;
    move = bestAcrossDays(place, after, context)
  ) {
    moves.push(move);
    after = commit(after, move);
  }
  return { moves, after };
}

/** Whether a place is picked up from: already served, or started by this plan. */
function started(place: Place, state: State, context: Context) {
  const placeOf = (seat: Seat) => context.children.find((c) => c.id === seat.child)?.place;
  return place.served || state.seats.some((seat) => placeOf(seat) === place.key);
}

interface Candidate {
  moves: Move[];
  seated: number;
  order: number;
}

function candidateFor(place: Place, state: State, context: Context): Candidate | null {
  const order = Math.min(...openChildren(context, place.key, state.seats).map((c) => c.order));
  if (started(place, state, context)) {
    const move = bestAcrossDays(place, state, context);
    return move ? { moves: [move], seated: move.children.length, order } : null;
  }
  // A school not served yet starts only with enough distinct children, all at once.
  if (openChildren(context, place.key, state.seats).length < context.setup.minimum) {
    return null;
  }
  const { moves } = bundle(place, state, context);
  const distinct = new Set(moves.flatMap((move) => move.children.map((child) => child.id))).size;
  return distinct >= context.setup.minimum ? { moves, seated: distinct, order } : null;
}

const outranks = (a: Candidate, b: Candidate | null) =>
  !b || a.seated > b.seated || (a.seated === b.seated && a.order < b.order);

/**
 * Seats one child ahead of everyone else, on each of their days. At a school not started yet that
 * means starting it, which still takes enough children: otherwise the child waits with the rest.
 */
function seatFirst(child: Child, place: Place, state: State, context: Context): State {
  let next = state;
  if (!started(place, state, context)) {
    return (candidateFor(place, state, context)?.moves ?? []).reduce(commit, state);
  }
  for (const day of child.days) {
    const seated = next.seats.some((seat) => seat.child === child.id && seat.day === day);
    const move = seated ? null : bestMove(place, day, { days: next.days, open: [child] }, context);
    next = move ? commit(next, move) : next;
  }
  return next;
}

/** Seats children greedily until nothing more fits. */
function fill(start: State, places: Place[], context: Context): State {
  let state = start;
  for (;;) {
    let best: Candidate | null = null;
    for (const place of places) {
      const candidate = candidateFor(place, state, context);
      if (candidate && outranks(candidate, best)) {
        best = candidate;
      }
    }
    if (!best) {
      return state;
    }
    state = best.moves.reduce(commit, state);
  }
}

/**
 * Seats waitlisted children on the representative routes: first the children who go ahead, one by
 * one; then greedily, each round committing the move (or, for a school not served yet, the bundle
 * reaching the minimum) that seats the most children, oldest lead first on ties, until nothing more
 * fits. A good plan, not a guaranteed best one. `fits` says how every child does, day by day.
 */
export function allocate(children: Child[], places: Place[], setup: Setup) {
  const context: Context = { setup, children, unknown: new Set() };
  let state: State = { days: setup.days, seats: [] };
  for (const id of setup.first ?? []) {
    const child = children.find((c) => c.id === id);
    const place = places.find((p) => p.key === child?.place);
    if (child && place) {
      state = seatFirst(child, place, state, context);
    }
  }
  state = fill(state, places, context);
  const fits = places.flatMap((place) => {
    const waitsForSchool = !started(place, state, context);
    // Not started: the seats its children would have if it did, on what everyone else left.
    const at = waitsForSchool ? bundle(place, state, context).after : state;
    return childFits(place, { state: at, waitsForSchool }, context);
  });
  return {
    seats: state.seats,
    days: state.days,
    fits,
    unknown: [...context.unknown].map((pair) => pair.split('>') as [string, string]),
  };
}
