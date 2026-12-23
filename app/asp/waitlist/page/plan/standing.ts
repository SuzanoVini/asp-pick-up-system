import type { DayOfWeek as Weekday } from '@/asp/_lib/engine/types';
import { ageOn, weekdayOf } from '@/asp/_lib/utils/dates';
import {
  type EnrolledRow,
  type PlanRow,
  type SchoolRow,
  schoolReady,
  specialTime,
  toMinutes,
  type VanRow,
} from './build';
import type { Trip, Visit } from './timetable';
import { type Days, sum } from './trips';

type Route = PlanRow['asp_routes'][number];

const stopsOf = (plan: PlanRow) => plan.asp_routes.flatMap((route) => route.asp_route_stops);

type Dates = Partial<Record<Weekday, string>>;

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] as const;

export interface StandingRules {
  today: string;
  boosterAge: number;
  /** Whose time wins on a weekday the school lets out at another time: the setting for the sheets. */
  specialTimeWins: 'school' | 'student';
  /** The newest sheet to go by. For a year still to come, any: its own sheets are the newest. */
  sheetsUntil?: string;
}

export interface StandingRows {
  plans: PlanRow[];
  vans: VanRow[];
  schools: SchoolRow[];
  enrolled: EnrolledRow[];
}

/** A child who is picked up on a weekday, with the time their school lets them out that day. */
interface Rider {
  id: string;
  school: string;
  ready: number;
  booster: boolean;
}

/** The time a school without one on file was last picked up at. */
function lastTime(school: string, plans: PlanRow[]): number {
  const stop = plans
    .flatMap(stopsOf)
    .find((s) => s.school_id === school && s.dismissal_time_snapshot !== null);
  return toMinutes(stop?.dismissal_time_snapshot) ?? 0;
}

/** One rider per child enrolled for pickup on this weekday, there or away on any one date. */
function ridersOn(day: Weekday, rows: StandingRows, rules: StandingRules) {
  const riders = new Map<string, Rider>();
  for (const child of rows.enrolled) {
    if (!child.contract_days.includes(day) || child.drop_off_days.includes(day)) {
      continue;
    }
    const school = rows.schools.find((s) => s.id === child.school_id);
    const special = specialTime(school, day);
    const own = toMinutes(child.dismissal_time);
    riders.set(child.student_id, {
      id: child.student_id,
      school: child.school_id,
      ready:
        (rules.specialTimeWins === 'school' ? (special ?? own) : own) ??
        (school ? schoolReady(school, day) : null) ??
        lastTime(child.school_id, rows.plans),
      booster: !child.date_of_birth || ageOn(child.date_of_birth, rules.today) < rules.boosterAge,
    });
  }
  return [...riders.values()];
}

/**
 * The sheet a weekday runs on: the latest one up to today with children on it, else the first one
 * prepared for later. A sheet nobody is seated on yet says nothing about the route.
 */
function currentSheet(sheets: PlanRow[], today: string): PlanRow | undefined {
  const used = sheets.filter((plan) => stopsOf(plan).length > 0);
  return used.find((plan) => plan.plan_date <= today) ?? used.at(-1);
}

interface Seating {
  day: Weekday;
  rows: StandingRows;
  trips: Map<string, Trip>;
}

/** The route's trip on this weekday, added when it isn't there yet; null on foot or without a van. */
function tripFor(route: Route, { day, rows, trips }: Seating): Trip | null {
  const van = rows.vans.find((v) => v.id === route.vehicle_id);
  if (!van || van.is_walking) {
    return null;
  }
  const key = `${van.id}:${route.run_number}`;
  const trip = trips.get(key) ?? {
    id: `${key}:${day}`,
    vehicleId: van.id,
    run: route.run_number,
    seats: van.kids_seats,
    boosterSeats: van.booster_seats,
    idle: false,
    visits: [],
  };
  trips.set(key, trip);
  return trip;
}

/** Puts a rider on a trip: at their school's stop when it makes one, else at a new last stop. */
function board(trip: Trip, rider: Rider) {
  const booster = rider.booster ? 1 : 0;
  const visit = trip.visits.find((stop: Visit) => stop.place === rider.school);
  if (visit) {
    visit.ready = Math.max(visit.ready, rider.ready);
    visit.earliest = Math.min(visit.earliest, rider.ready);
    visit.children += 1;
    visit.boosters += booster;
    return;
  }
  trip.visits.push({
    place: rider.school,
    ready: rider.ready,
    earliest: rider.ready,
    children: 1,
    boosters: booster,
  });
}

const aboard = (trip: Trip) => trip.visits.reduce((sum, visit) => sum + visit.children, 0);

const schoolsOf = (route: Route) => route.asp_route_stops.map((stop) => stop.school_id);

/**
 * The trip a past route points to on this weekday: one that already takes any of its schools, else
 * the same van and run, unless that is now busy elsewhere: then a run of its own, after the others.
 */
function tripLike(route: Route, at: Seating): Trip | null {
  const schools = schoolsOf(route);
  const alike = [...at.trips.values()].filter((trip) =>
    trip.visits.some((visit) => schools.includes(visit.place))
  );
  const withSeat = alike.find((trip) => aboard(trip) < trip.seats);
  if (withSeat) {
    return withSeat;
  }
  const own = [...at.trips.values()].filter((trip) => trip.vehicleId === route.vehicle_id);
  const busy = own.some((trip) => trip.run === route.run_number && aboard(trip) > 0);
  const run = busy ? Math.max(...own.map((trip) => trip.run)) + 1 : route.run_number;
  return tripFor({ ...route, run_number: run }, at);
}

/**
 * Seats a rider who isn't on the current sheet (away that day): with their school's others when
 * there is a seat, on their usual van if it is one of those, else as on the last route that took
 * the child, or their school, on any day. False when no route ever took them.
 */
function seatAway(rider: Rider, at: Seating, sheets: PlanRow[]): boolean {
  const routes = sheets.flatMap((plan) => plan.asp_routes);
  const past =
    routes.find((route) => route.asp_route_stops.some((s) => s.student_id === rider.id)) ??
    routes.find((route) => schoolsOf(route).includes(rider.school));
  if (at.rows.vans.find((van) => van.id === past?.vehicle_id)?.is_walking) {
    return true;
  }
  const usual = (trip: Trip) => (trip.vehicleId === past?.vehicle_id ? 0 : 1);
  const others = [...at.trips.values()]
    .filter((trip) => trip.visits.some((visit) => visit.place === rider.school))
    .sort((a, b) => usual(a) - usual(b));
  // With every seat taken, one of their school's trips is over full: it has no room to offer.
  const trip = others.find((t) => aboard(t) < t.seats) ?? (past && tripLike(past, at)) ?? others[0];
  if (trip) {
    board(trip, rider);
  }
  return trip !== undefined;
}

/** Vans that go nowhere on a weekday: free all afternoon, but someone has to drive them. */
function idleVans(day: Weekday, vans: VanRow[], trips: Trip[]): Trip[] {
  return vans
    .filter((van) => van.is_automatic && !van.is_walking)
    .filter((van) => !trips.some((trip) => trip.vehicleId === van.id))
    .map((van) => ({
      id: `idle:${van.id}:${day}`,
      vehicleId: van.id,
      run: 1,
      seats: van.kids_seats,
      boosterSeats: van.booster_seats,
      idle: true,
      visits: [],
    }));
}

/** One weekday's trips: the current sheet's vans and stops, with every child enrolled for the day. */
function standingDay(sheet: PlanRow, sheets: PlanRow[], at: Seating, riders: Rider[]) {
  const waiting = new Map(riders.map((rider) => [rider.id, rider]));
  for (const route of [...sheet.asp_routes].sort((a, b) => a.run_number - b.run_number)) {
    const trip = tripFor(route, at);
    for (const stop of [...route.asp_route_stops].sort((a, b) => a.order_index - b.order_index)) {
      const rider = waiting.get(stop.student_id);
      // Someone not enrolled for this weekday came once: the seat is free on the others.
      if (rider && (trip || route.vehicle_id !== null)) {
        waiting.delete(rider.id);
        if (trip) {
          board(trip, rider);
        }
      }
    }
  }
  const away = [...waiting.values()];
  const left = new Set(away.filter((rider) => !seatAway(rider, at, sheets)).map(({ id }) => id));
  const out = new Set([...at.trips.values()].filter((t) => aboard(t) > 0).map((t) => t.vehicleId));
  // A van with nobody to pick up on any trip stays at the gym.
  const running = [...at.trips.values()].filter((trip) => out.has(trip.vehicleId));
  return {
    trips: [...running, ...idleVans(at.day, at.rows.vans, running)],
    left,
    assumed: away.length - left.size,
  };
}

/**
 * The routes as they run now, weekday by weekday: the vans, trips and stops of the current sheet,
 * with everyone enrolled for that weekday in a seat, whether or not they were there on that date.
 * `served` are the schools an enrolled child has been put on a route from; `over`, the trips with more
 * enrolled children than seats.
 */
export function standingWeek(all: StandingRows, rules: StandingRules) {
  const still = all.enrolled.filter((child) => !child.end_date || child.end_date >= rules.today);
  const rows = { ...all, enrolled: still };
  const sheets = [...rows.plans].sort((a, b) => b.plan_date.localeCompare(a.plan_date));
  const routed = new Set(sheets.flatMap(stopsOf).map((stop) => stop.student_id));
  const week = WEEK.flatMap((day) => {
    const own = sheets.filter((plan) => weekdayOf(plan.plan_date) === day);
    const sheet = currentSheet(own, rules.sheetsUntil ?? rules.today) ?? own[0];
    if (!sheet) {
      return [];
    }
    const riders = ridersOn(day, rows, rules);
    const newest = [...own, ...sheets.filter((plan) => !own.includes(plan))];
    const seated = standingDay(sheet, newest, { day, rows, trips: new Map() }, riders);
    const sent = riders.filter(({ id }) => routed.has(id) && !seated.left.has(id));
    return [{ day, date: sheet.plan_date, ...seated, schools: sent.map((rider) => rider.school) }];
  });
  return {
    days: Object.fromEntries(week.map(({ day, trips }) => [day, trips])) as Days,
    dates: Object.fromEntries(week.map(({ day, date }) => [day, date])) as Dates,
    served: new Set([
      ...week.flatMap(({ schools }) => schools),
      ...rows.schools.filter(({ service }) => service === 'keep').map(({ id }) => id),
    ]),
    over: week.flatMap(({ day, trips }) =>
      trips.flatMap((trip) => {
        const by = Math.max(
          aboard(trip) - trip.seats,
          sum(trip.visits.map(({ boosters }) => boosters)) - trip.boosterSeats
        );
        return by > 0 ? [{ day, trip: trip.id, by }] : [];
      })
    ),
    unseated: sum(week.map(({ left }) => left.size)),
    assumed: sum(week.map(({ assumed }) => assumed)),
  };
}
