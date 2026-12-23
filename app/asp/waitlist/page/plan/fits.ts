import type { DayOfWeek as Weekday } from '@/asp/_lib/engine/types';
import type { TimeProblem, Trip } from './timetable';
import {
  type Child,
  type Context,
  fitting,
  type On,
  type Place,
  type Seat,
  type State,
  sum,
  tryChildren,
  tryTrip,
} from './trips';

/** A seat with the trip it is on, as it stands once everyone is seated. */
export interface SeatDetail extends Seat {
  back: number;
  seatsLeft: number;
  stops: string[];
}

export type DayProblem =
  | { reason: 'stopped' | 'no-route' | 'no-time' | 'unknown' | 'seats' | 'booster' | 'birth-date' }
  | { reason: 'late' | 'wait'; by: number; atLeast: boolean };

export interface DayFit {
  day: Weekday;
  /** Seated, or (a school not started yet) the seat it would have once it starts. */
  seat: SeatDetail | null;
  /** Without a seat only because families ahead take it: the one they would have on today's route. */
  alone: SeatDetail | null;
  problem: DayProblem | null;
}

export interface ChildFit {
  child: string;
  /** True when the seats only count once their school has enough children to start. */
  waitsForSchool: boolean;
  days: DayFit[];
}

/** The seat with its trip as it stands in `state`. */
export function detail(seat: Seat, state: State, context: Context): SeatDetail {
  const trips = state.days[seat.day] ?? [];
  const trip = trips.find((t) => t.id === seat.trip) as Trip;
  const check = tryTrip({ trips, trip }, trip.visits, context);
  return {
    ...seat,
    back: (check.ok && check.trips.find((t) => t.id === trip.id)?.back) || 0,
    seatsLeft: trip.seats - sum(trip.visits.map((visit) => visit.children)),
    stops: trip.visits.map((visit) => visit.place),
  };
}

/** Why one trip can't take one more child: the closest it gets. */
function problemOnTrip(on: On, child: Child, ready: number, context: Context): DayProblem {
  if (on.trip.seats <= sum(on.trip.visits.map((visit) => visit.children))) {
    return { reason: 'seats' };
  }
  if (fitting([child], on.trip).length === 0) {
    return { reason: child.boosterUnknown ? 'birth-date' : 'booster' };
  }
  const checks = tryChildren(on, [child], ready, context).map(({ check }) => check);
  if (checks.some((check) => !check.ok && check.reason === 'unknown')) {
    return { reason: 'unknown' };
  }
  const [closest] = checks
    .filter((check): check is TimeProblem => !check.ok && check.reason !== 'unknown')
    .sort((a, b) => a.by - b.by);
  return closest
    ? { reason: closest.reason, by: closest.by, atLeast: closest.atLeast }
    : { reason: 'seats' };
}

// The most useful reason first: what could still change, then what comes closest.
const REASONS: DayProblem['reason'][] = [
  'unknown',
  'birth-date',
  'late',
  'wait',
  'booster',
  'seats',
];

function problemOn(
  child: Child,
  place: Place,
  day: Weekday,
  at: { state: State; context: Context }
) {
  const trips = at.state.days[day];
  const ready = place.ready[day];
  if (place.stopped) {
    return { reason: 'stopped' as const };
  }
  // First: an owner can fill in a time today, and it is missing whichever day gets a route.
  if (ready === undefined) {
    return { reason: 'no-time' as const };
  }
  if (!trips) {
    return { reason: 'no-route' as const };
  }
  const problems = trips.map((trip) => problemOnTrip({ trips, trip }, child, ready, at.context));
  const by = (problem: DayProblem) => ('by' in problem ? problem.by : 0);
  problems.sort((a, b) => REASONS.indexOf(a.reason) - REASONS.indexOf(b.reason) || by(a) - by(b));
  return problems[0] ?? { reason: 'seats' as const };
}

/** How each of a place's children does on each of their days, with the seats given out as in `state`. */
export function childFits(
  place: Place,
  at: {
    state: State;
    waitsForSchool: boolean;
    alone: (child: Child, day: Weekday) => SeatDetail | null;
  },
  context: Context
): ChildFit[] {
  const { state, waitsForSchool, alone } = at;
  return context.children
    .filter((child) => child.place === place.key)
    .map((child) => ({
      child: child.id,
      waitsForSchool,
      days: child.days.map((day) => {
        const seat = state.seats.find((s) => s.child === child.id && s.day === day);
        if (seat) {
          return { day, seat: detail(seat, state, context), alone: null, problem: null };
        }
        const problem = problemOn(child, place, day, { state, context });
        return { day, seat: null, alone: alone(child, day), problem };
      }),
    }));
}
