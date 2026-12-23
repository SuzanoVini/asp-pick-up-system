/** Where the vans start and finish. */
export const GYM = 'gym';

/** One stop: the children of one school picked up together. Times are minutes after midnight. */
export interface Visit {
  /** A school id, or `prospect:<id>` for a school not served yet. */
  place: string;
  /** When the last of its children is let out. */
  ready: number;
  /** When the first of its children is let out: their wait is counted from here. */
  earliest: number;
  children: number;
  boosters: number;
}

export interface Trip {
  id: string;
  vehicleId: string;
  /** The van's trips run in this order. */
  run: number;
  seats: number;
  boosterSeats: number;
  /** The van stays at the gym that weekday: using it takes one more driver. */
  idle: boolean;
  visits: Visit[];
}

export interface Margins {
  /** Class start, minutes after midnight (3:45 pm = 945). */
  classStart: number;
  readyMinutes: number;
  loadMinutesPerStop: number;
  turnaroundMinutes: number;
  maxWaitMinutes: number;
}

/** Padded drive minutes between two places, or null when it isn't known yet. */
export type Drive = (from: string, to: string) => number | null;

/** Why a van's day fails: `by` is how many minutes too long; `atLeast` when some legs aren't known. */
export type TimeProblem = { ok: false; reason: 'late' | 'wait'; by: number; atLeast: boolean };

export type DayCheck =
  | { ok: true; trips: { id: string; depart: number; back: number }[] }
  | TimeProblem
  | { ok: false; reason: 'unknown'; missing: [string, string][] };

/** Every leg a trip drives, from the gym round to the gym. */
export function legsOf(trip: Trip): [string, string][] {
  const places = [GYM, ...trip.visits.map((visit) => visit.place), GYM];
  return places.slice(1).map((place, index) => [places[index] ?? GYM, place]);
}

function missingLegs(trips: Trip[], drive: Drive) {
  return trips.flatMap(legsOf).filter(([from, to]) => drive(from, to) === null);
}

/** Drives one trip from `depart`: when it is back, and how far it is over each limit. */
function runTrip(trip: Trip, depart: number, drive: Drive, margins: Margins) {
  let clock = depart;
  let from = GYM;
  let wait = 0;
  for (const visit of trip.visits) {
    const pickup = Math.max(clock + (drive(from, visit.place) ?? 0), visit.ready);
    wait = Math.max(wait, pickup - visit.earliest - margins.maxWaitMinutes);
    clock = pickup + margins.loadMinutesPerStop;
    from = visit.place;
  }
  const back = clock + (drive(from, GYM) ?? 0);
  return { back, wait, late: Math.max(0, back + margins.readyMinutes - margins.classStart) };
}

/** How far a trip that runs today is already over the limits, and its drive times not known yet. */
export interface Standing {
  late: number;
  wait: number;
  missing: [string, string][];
}

/** Drives a van's trips one after the other, unknown drive times counting as zero. */
function driveDay(trips: Trip[], drive: Drive, margins: Margins) {
  const driven = trips.filter((trip) => trip.visits.length > 0).sort((a, b) => a.run - b.run);
  let free: number | null = null;
  return driven.map((trip) => {
    const first = trip.visits[0] as Visit;
    const depart: number =
      free === null
        ? first.ready - (drive(GYM, first.place) ?? 0)
        : free + margins.turnaroundMinutes;
    const run = runTrip(trip, depart, drive, margins);
    free = run.back;
    return { trip, depart, ...run };
  });
}

/** What a van's trips are like today, before anyone is added. */
export function standingOf(trips: Trip[], drive: Drive, margins: Margins): [string, Standing][] {
  return driveDay(trips, drive, margins).map(({ trip, late, wait }) => [
    trip.id,
    { late, wait, missing: missingLegs([trip], drive) },
  ]);
}

/**
 * Whether one van's afternoon works: its first trip leaves the gym just in time for its first stop,
 * a later trip leaves once the van is back plus the turnaround, nobody waits too long after
 * dismissal, and every trip is back at the gym in time to get ready for class. A trip that is
 * over a limit today evidently works as it is: it just can't get any worse.
 *
 * A drive time that isn't known counts as zero first: a day that fails even so fails whatever the
 * real time is (a longer drive only makes everything later), so it isn't worth looking up. Except
 * for the route as it runs today, which everything is measured against: that is looked up first.
 */
export function checkVanDay(
  trips: Trip[],
  drive: Drive,
  margins: Margins,
  today: Map<string, Standing> = new Map()
): DayCheck {
  const running = trips.flatMap((trip) => today.get(trip.id)?.missing ?? []);
  const missing = [
    ...running,
    ...missingLegs(
      trips.filter((t) => t.visits.length > 0),
      drive
    ),
  ];
  if (running.length > 0) {
    return { ok: false, reason: 'unknown', missing };
  }
  const runs = driveDay(trips, drive, margins);
  for (const { trip, wait, late } of runs) {
    const now = today.get(trip.id);
    const atLeast = missing.length > 0;
    if (wait > (now?.wait ?? 0)) {
      return { ok: false, reason: 'wait', by: wait, atLeast };
    }
    if (late > (now?.late ?? 0)) {
      return { ok: false, reason: 'late', by: late, atLeast };
    }
  }
  return missing.length > 0
    ? { ok: false, reason: 'unknown', missing }
    : { ok: true, trips: runs.map(({ trip, depart, back }) => ({ id: trip.id, depart, back })) };
}
