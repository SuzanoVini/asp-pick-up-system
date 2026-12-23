import type { DayOfWeek as Weekday } from '@/asp/_lib/engine/types';
import { childFits, detail } from './fits';
import { type DayCheck, standingOf, type Trip, type Visit } from './timetable';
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

type Cost = Pick<Move, 'children' | 'added' | 'extra'>;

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

// More children, then the least extra: vans back later, plus vans out longer.
const better = (a: Cost, b: Cost) =>
  a.children.length === b.children.length
    ? a.added + a.extra < b.added + b.extra
    : a.children.length > b.children.length;

/** The days, who is still to be seated, and whether vans that stay at the gym may be used. */
interface Room {
  days: Days;
  open: Child[];
  idle: boolean;
}

/** The single best way to seat some of a place's open children on one weekday. */
function bestMove(place: Place, day: Weekday, at: Room, context: Context) {
  const trips = at.days[day];
  const ready = place.ready[day];
  const wanting = place.stopped ? [] : at.open.filter((child) => child.days.includes(day));
  if (!trips || ready === undefined || wanting.length === 0) {
    return null;
  }
  let best: Move | null = null;
  for (const trip of trips.filter((t) => at.idle || !t.idle)) {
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
    extraVan: move.trip.idle,
  }));

/** A place's open children: not yet seated on that day (or on any day, without one). */
function openChildren(context: Context, place: string, seats: Seat[], day?: Weekday) {
  return context.children.filter(
    (child) =>
      child.place === place &&
      !seats.some((seat) => seat.child === child.id && (day === undefined || seat.day === day))
  );
}

/** The seats given so far, and whether vans that stay at the gym may be used now. */
type Round = State & { idle: boolean };

const commit = (state: Round, move: Move): Round => ({
  ...state,
  days: applied(state.days, move),
  seats: [...state.seats, ...seatsOf(move)],
});

/** The best single move for a place across its weekdays. */
function bestAcrossDays(place: Place, state: Round, context: Context) {
  let best: Move | null = null;
  for (const day of Object.keys(place.ready) as Weekday[]) {
    const open = openChildren(context, place.key, state.seats, day);
    const move = bestMove(place, day, { ...state, open }, context);
    if (move && (!best || better(move, best))) {
      best = move;
    }
  }
  return best;
}

/** As many of a place's children as fit, move by move, on a copy of the days. */
function bundle(place: Place, state: Round, context: Context) {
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

function candidateFor(place: Place, state: Round, context: Context): Candidate | null {
  const order = Math.min(...openChildren(context, place.key, state.seats).map((c) => c.order));
  if (started(place, state, context)) {
    const move = bestAcrossDays(place, state, context);
    return move ? { moves: [move], seated: move.children.length, order } : null;
  }
  // A school not served yet starts only with enough distinct children, all at once.
  const needed = Math.max(1, context.setup.minimum - place.enrolled);
  if (openChildren(context, place.key, state.seats).length < needed) {
    return null;
  }
  const { moves } = bundle(place, state, context);
  const distinct = new Set(moves.flatMap((move) => move.children.map((child) => child.id))).size;
  return distinct >= needed ? { moves, seated: distinct, order } : null;
}

const outranks = (a: Candidate, b: Candidate | null) =>
  !b || a.seated > b.seated || (a.seated === b.seated && a.order < b.order);

/**
 * Seats one child ahead of everyone else, on each of their days. At a school not started yet that
 * means starting it, which still takes enough children: otherwise the child waits with the rest.
 */
function seatFirst(child: Child, place: Place, state: Round, context: Context): Round {
  let next = state;
  if (!started(place, state, context)) {
    return (candidateFor(place, state, context)?.moves ?? []).reduce(commit, state);
  }
  for (const day of child.days) {
    const seated = next.seats.some((seat) => seat.child === child.id && seat.day === day);
    const move = seated ? null : bestMove(place, day, { ...next, open: [child] }, context);
    next = move ? commit(next, move) : next;
  }
  return next;
}

/** Seats children greedily until nothing more fits. */
function fill(start: Round, places: Place[], context: Context): Round {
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

/** Seats these children one by one, on the vans that run today first. */
function seatEach(ids: string[], start: Round, places: Place[], context: Context): Round {
  let state = start;
  for (const id of ids) {
    const child = context.children.find((c) => c.id === id);
    const place = places.find((p) => p.key === child?.place);
    for (const idle of child && place ? [false, true] : []) {
      state = seatFirst(child as Child, place as Place, { ...state, idle }, context);
    }
  }
  return state;
}

/** Children seated on every day they asked for, then on any day, then seats, then on fewer extra vans. */
function scoreOf({ seats }: State, children: Child[]): number[] {
  const days = (child: Child) => seats.filter((seat) => seat.child === child.id).length;
  const counts = children.map((child) => ({ got: days(child), asked: child.days.length }));
  return [
    counts.filter(({ got, asked }) => got === asked && got > 0).length,
    counts.filter(({ got }) => got > 0).length,
    seats.length,
    -seats.filter((seat) => seat.extraVan).length,
  ];
}

function beats(a: number[], b: number[]) {
  const at = a.findIndex((value, index) => value !== b[index]);
  return at >= 0 && (a[at] ?? 0) > (b[at] ?? 0);
}

/**
 * Fills the empty seats of the vans that run today, then what is left with vans that stay at the
 * gym, so as many children as possible sign up. Starts from the better of two orders (biggest group
 * first, or children with the fewest days first), then lets each school go first in turn for as
 * long as that seats more.
 * ponytail: this can stop at a plan nothing simple improves, not provably the best one. For the
 * dozens of children a waitlist has that is close; an exact search is the upgrade.
 */
function fillBest(start: Round, places: Place[], context: Context): Round {
  const all = (first: string[]) => {
    const running = seatEach(first, { ...start, idle: false }, places, context);
    return fill({ ...fill(running, places, context), idle: true }, places, context);
  };
  const score = (plan: Round) => scoreOf(plan, context.children);
  const open = context.children.filter((c) => !start.seats.some((seat) => seat.child === c.id));
  const fewest = [...open].sort((a, b) => a.days.length - b.days.length || a.order - b.order);
  let order: string[] = [];
  let best = all(order);
  const attempt = (next: string[]) => {
    const plan = all(next);
    const improves = beats(score(plan), score(best));
    if (improves) {
      best = plan;
      order = next;
    }
    return improves;
  };
  attempt(fewest.map((child) => child.id));
  for (let improved = true; improved; ) {
    improved = false;
    for (const { key } of places) {
      const own = open.filter((child) => child.place === key).map((child) => child.id);
      improved = attempt([...own, ...order.filter((id) => !own.includes(id))]) || improved;
    }
  }
  return best;
}

/** Each trip as it runs today, van by van. */
function standingTrips({ days, drive, margins }: Setup) {
  return new Map(
    Object.values(days).flatMap((trips) =>
      [...new Set(trips.map((trip) => trip.vehicleId))].flatMap((van) =>
        standingOf(
          trips.filter((trip) => trip.vehicleId === van),
          drive,
          margins
        )
      )
    )
  );
}

/**
 * Seats waitlisted children in the empty seats of the routes that run today: first those already
 * offered a place, then those moved up by hand, then whoever fills the most seats. A school not
 * served yet starts only with enough children at once. `fits` says how every child does, day by
 * day: the seat they get, else the one they would have if no other family were waiting.
 */
export function allocate(children: Child[], places: Place[], setup: Setup) {
  const context: Context = { setup, children, unknown: new Set(), today: standingTrips(setup) };
  const none: Round = { days: setup.days, seats: [], idle: false };
  const promised = seatEach(setup.offered ?? [], none, places, context);
  const chosen = seatEach(setup.first ?? [], promised, places, context);
  const state = fillBest(chosen, places, context);
  const fits = places.flatMap((place) => {
    const waitsForSchool = !started(place, state, context);
    // Not started: the seats its children would have if it did, on what everyone else left.
    const at = waitsForSchool ? bundle(place, state, context).after : state;
    const alone = (child: Child, day: Weekday) => {
      const room = { days: promised.days, open: [child] };
      const move =
        bestMove(place, day, { ...room, idle: false }, context) ??
        bestMove(place, day, { ...room, idle: true }, context);
      const seat = move && seatsOf(move)[0];
      return seat ? detail(seat, commit(promised, move), context) : null;
    };
    return childFits(place, { state: at, waitsForSchool, alone }, context);
  });
  return {
    seats: state.seats,
    days: state.days,
    fits,
    unknown: [...context.unknown].map((pair) => pair.split('>') as [string, string]),
  };
}
