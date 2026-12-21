import type { DayOfWeek as Weekday } from '@/asp/_lib/engine/types';
import type { Child, Place, Seat } from './allocate';
import { GYM } from './timetable';

export interface SchoolPlan {
  key: string;
  served: boolean;
  /** Children seated in the plan, by weekday, with the trip that takes them. */
  seated: Partial<Record<Weekday, { child: string; trip: string }[]>>;
  /** Distinct children seated on at least one day. */
  seatedCount: number;
  /** Distinct children waiting for this school. */
  demand: number;
  /** Why some children aren't seated, in plain words; null when all are. */
  reason: string | null;
}

interface Context {
  minimum: number;
  located: Set<string>;
  routeDays: Weekday[];
  unknown: [string, string][];
}

function reasonFor(place: Place, children: Child[], seatedCount: number, context: Context) {
  if (!place.served && seatedCount === 0 && children.length < context.minimum) {
    const more = context.minimum - children.length;
    return `Waiting for ${more} more ${more === 1 ? 'child' : 'children'}`;
  }
  if (!context.located.has(place.key)) {
    return "Unknown: the address isn't on the map yet";
  }
  const lookups = context.unknown.filter(([from, to]) => from === place.key || to === place.key);
  if (lookups.length > 0) {
    return `Unknown: ${lookups.length} drive times to look up`;
  }
  const noRoute = [...new Set(children.flatMap((child) => child.days))].filter(
    (day) => !context.routeDays.includes(day)
  );
  if (
    seatedCount === 0 &&
    noRoute.length > 0 &&
    noRoute.length === new Set(children.flatMap((c) => c.days)).size
  ) {
    return `Unknown: no route for ${noRoute.join(', ')} yet`;
  }
  const unsure = children.filter((child) => child.boosterUnknown).length;
  if (unsure > 0) {
    return `Booster need unknown: add the birth date of ${unsure} ${unsure === 1 ? 'child' : 'children'}`;
  }
  return 'No room left in this plan (seats or time)';
}

const isSeated = (seated: SchoolPlan['seated'], day: Weekday, child: string) =>
  (seated[day] ?? []).some((seat) => seat.child === child);

/** What the plan does for each school, with a reason for children left over. */
export function summarize(
  children: Child[],
  places: Place[],
  seats: Seat[],
  context: Context
): SchoolPlan[] {
  return places.map((place) => {
    const theirs = children.filter((child) => child.place === place.key);
    const mine = seats.filter((seat) => theirs.some((child) => child.id === seat.child));
    const seated: SchoolPlan['seated'] = {};
    for (const seat of mine) {
      seated[seat.day] = [...(seated[seat.day] ?? []), { child: seat.child, trip: seat.trip }];
    }
    const seatedCount = new Set(mine.map((seat) => seat.child)).size;
    const left = theirs.some((child) => child.days.some((day) => !isSeated(seated, day, child.id)));
    return {
      key: place.key,
      served: place.served,
      seated,
      seatedCount,
      demand: theirs.length,
      reason: left ? reasonFor(place, theirs, seatedCount, context) : null,
    };
  });
}

/** The drive times to look up first: those from and to the gym, then the rest, up to `limit`. */
export function lookupsFirst(unknown: [string, string][], limit: number): [string, string][] {
  const gym = unknown.filter(([from, to]) => from === GYM || to === GYM);
  const rest = unknown.filter(([from, to]) => from !== GYM && to !== GYM);
  return [...gym, ...rest].slice(0, limit);
}
