import type { DayOfWeek } from '@/asp/_lib/engine/types';
import type { EntryRow } from './build';
import type { ChildFit } from './fits';
import { daysWithSeat } from './outlook';

interface PlanParts {
  fits: Record<string, ChildFit>;
  over: { day: DayOfWeek; trip: string; by: number }[];
  trips: Record<string, string>;
}

/** Places already given that the routes can't hold any more, as sentences. */
export function brokenPromises(
  entries: (Pick<EntryRow, 'id' | 'status'> & { child_name: string })[],
  { fits, over, trips }: PlanParts
): string[] {
  const offers = entries.flatMap((entry) => {
    const fit = fits[entry.id];
    if (entry.status !== 'offered' || !fit) {
      return [];
    }
    const seats = daysWithSeat(fit);
    // Without a drive time nothing can be said, so nothing is claimed to be lost.
    const lost = fit.days
      .filter(({ day, problem }) => !seats.includes(day) && problem?.reason !== 'unknown')
      .map(({ day }) => day);
    return lost.length > 0
      ? [`${entry.child_name} was offered ${lost.join(', ')}: no seat now.`]
      : [];
  });
  const full = over.map(
    ({ day, trip, by }) =>
      `${day}, ${trips[trip] ?? 'a trip'}: ${by} more enrolled ${by === 1 ? 'child' : 'children'} than seats.`
  );
  return [...offers, ...full];
}

interface Assumed {
  entry: Pick<EntryRow, 'date_of_birth' | 'school_id'>;
  fit: ChildFit | undefined;
  /** The year is still to come. */
  future: boolean;
  confirmed: boolean;
}

/** What an answer takes for granted, which could still change it. */
export function assumptionsOf({ entry, fit, future, confirmed }: Assumed): string[] {
  const extra = fit?.days.filter((day) => day.seat?.extraVan).map(({ day }) => day) ?? [];
  return [
    !entry.date_of_birth && 'No birth date: counted as needing a booster seat.',
    future && entry.school_id && !confirmed && "The school's times for that year aren't confirmed.",
    extra.length > 0 && `${extra.join(', ')} needs one more van and driver.`,
    future && 'Based on the routes so far and on the drivers being found.',
  ].filter((text) => typeof text === 'string');
}
