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

export type DayCheck =
  | { ok: true; back: number[] }
  | { ok: false; reason: 'late' | 'wait' }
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
    if (pickup - visit.earliest > margins.maxWaitMinutes) {
      return { ok: false as const, reason: 'wait' as const };
    }
    clock = pickup + margins.loadMinutesPerStop;
    from = visit.place;
  }
  const back = clock + (drive(from, GYM) ?? 0);
  return back + margins.readyMinutes > margins.classStart
    ? { ok: false as const, reason: 'late' as const }
    : { ok: true as const, back };
}

/**
 * Whether one van's afternoon works: its first trip leaves the gym just in time for its first stop,
 * a later trip leaves once the van is back plus the turnaround, nobody waits too long after
 * dismissal, and every trip is back at the gym in time to get ready for class.
 */
export function checkVanDay(trips: Trip[], drive: Drive, margins: Margins): DayCheck {
  const driven = trips.filter((trip) => trip.visits.length > 0).sort((a, b) => a.run - b.run);
  const missing = missingLegs(driven, drive);
  if (missing.length > 0) {
    return { ok: false, reason: 'unknown', missing };
  }
  const back: number[] = [];
  for (const trip of driven) {
    const first = trip.visits[0] as Visit;
    const previous = back.at(-1);
    const depart =
      previous === undefined
        ? first.ready - (drive(GYM, first.place) ?? 0)
        : previous + margins.turnaroundMinutes;
    const result = runTrip(trip, depart, drive, margins);
    if (!result.ok) {
      return result;
    }
    back.push(result.back);
  }
  return { ok: true, back };
}
