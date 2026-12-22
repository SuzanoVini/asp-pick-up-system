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

/** Drives one trip from `depart`; returns when it is back at the gym, or why it can't work. */
function runTrip(trip: Trip, depart: number, drive: Drive, margins: Margins) {
  let clock = depart;
  let from = GYM;
  for (const visit of trip.visits) {
    const pickup = Math.max(clock + (drive(from, visit.place) ?? 0), visit.ready);
    const over = pickup - visit.earliest - margins.maxWaitMinutes;
    if (over > 0) {
      return { ok: false as const, reason: 'wait' as const, by: over };
    }
    clock = pickup + margins.loadMinutesPerStop;
    from = visit.place;
  }
  const back = clock + (drive(from, GYM) ?? 0);
  const over = back + margins.readyMinutes - margins.classStart;
  return over > 0
    ? { ok: false as const, reason: 'late' as const, by: over }
    : { ok: true as const, back };
}

/**
 * Whether one van's afternoon works: its first trip leaves the gym just in time for its first stop,
 * a later trip leaves once the van is back plus the turnaround, nobody waits too long after
 * dismissal, and every trip is back at the gym in time to get ready for class.
 *
 * A drive time that isn't known counts as zero first: a day that fails even so fails whatever the
 * real time is (a longer drive only makes everything later), so it isn't worth looking up.
 */
export function checkVanDay(trips: Trip[], drive: Drive, margins: Margins): DayCheck {
  const driven = trips.filter((trip) => trip.visits.length > 0).sort((a, b) => a.run - b.run);
  const missing = missingLegs(driven, drive);
  const done: { id: string; depart: number; back: number }[] = [];
  for (const trip of driven) {
    const first = trip.visits[0] as Visit;
    const previous = done.at(-1);
    const depart = previous
      ? previous.back + margins.turnaroundMinutes
      : first.ready - (drive(GYM, first.place) ?? 0);
    const result = runTrip(trip, depart, drive, margins);
    if (!result.ok) {
      return { ...result, atLeast: missing.length > 0 };
    }
    done.push({ id: trip.id, depart, back: result.back });
  }
  return missing.length > 0 ? { ok: false, reason: 'unknown', missing } : { ok: true, trips: done };
}
