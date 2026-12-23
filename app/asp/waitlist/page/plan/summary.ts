import type { DayOfWeek as Weekday } from '@/asp/_lib/engine/types';
import { problemText } from './fit-text';
import type { ChildFit } from './fits';
import type { Child, Place, Seat } from './trips';

export interface SchoolPlan {
  key: string;
  /** On the current routes. */
  served: boolean;
  /** Children already enrolled from it. */
  enrolled: number;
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
}

const plural = (n: number) => (n === 1 ? 'child' : 'children');

function reasonFor(place: Place, theirs: Child[], fits: ChildFit[], context: Context) {
  const missing = fits.flatMap((fit) => fit.days.filter((day) => !day.seat));
  const waiting = fits.some((fit) => fit.waitsForSchool);
  if (missing.length === 0 && !waiting) {
    return null;
  }
  if (!context.located.has(place.key)) {
    return "Unknown: the address isn't on the map yet";
  }
  const needed = Math.max(1, context.minimum - place.enrolled);
  const more = needed - theirs.length;
  if (waiting && more > 0) {
    return `Waiting for ${more} more ${plural(more)}`;
  }
  const unsure = fits.filter((fit) =>
    fit.days.some((day) => day.problem?.reason === 'birth-date')
  ).length;
  if (unsure > 0) {
    return `Booster need unknown: add the birth date of ${unsure} ${plural(unsure)}`;
  }
  const couldRide = fits.filter((fit) => fit.days.some((day) => day.seat)).length;
  if (waiting && couldRide > 0) {
    return `Only ${couldRide} of the ${needed} children needed to start fit`;
  }
  return [...new Set(missing.map(problemText))].join('. ');
}

/** What the plan does for each school, with a reason for children left over. */
export function summarize(
  children: Child[],
  places: Place[],
  result: { seats: Seat[]; fits: ChildFit[] },
  context: Context
): SchoolPlan[] {
  return places.map((place) => {
    const theirs = children.filter((child) => child.place === place.key);
    const ids = new Set(theirs.map((child) => child.id));
    const mine = result.seats.filter((seat) => ids.has(seat.child));
    const seated: SchoolPlan['seated'] = {};
    for (const seat of mine) {
      seated[seat.day] = [...(seated[seat.day] ?? []), { child: seat.child, trip: seat.trip }];
    }
    return {
      key: place.key,
      served: place.served,
      enrolled: place.enrolled,
      seated,
      seatedCount: new Set(mine.map((seat) => seat.child)).size,
      demand: theirs.length,
      reason: reasonFor(
        place,
        theirs,
        result.fits.filter((fit) => ids.has(fit.child)),
        context
      ),
    };
  });
}
