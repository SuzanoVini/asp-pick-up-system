import { type EntryRow, placeKey } from './build';
import type { ChildFit } from './fits';

/**
 * How well a family fits the routes that run today, best first: a seat every day, on some days,
 * only with a van that stays at the gym today, room but for the families ahead, only once their
 * school has enough children to start, not known yet, or no room.
 */
export const FIT_LEVELS = ['all', 'some', 'extra', 'taken', 'starts', 'unknown', 'none'] as const;
export type FitLevel = (typeof FIT_LEVELS)[number];

// What an owner can still fill in or look up: not the same as "no room".
const OPEN_QUESTIONS = ['unknown', 'birth-date', 'no-route', 'no-time'];

/** For a family with a seat on some day. */
function seatedLevel(days: ChildFit['days']): FitLevel {
  const running = days.filter((day) => day.seat && !day.seat.extraVan).length;
  if (running === 0) {
    return 'extra';
  }
  return running === days.length ? 'all' : 'some';
}

export function fitLevel(fit: ChildFit | undefined): FitLevel {
  if (!fit || fit.days.length === 0) {
    return 'unknown';
  }
  const seated = fit.days.some((day) => day.seat);
  const room = seated || fit.days.some((day) => day.alone);
  if (fit.waitsForSchool && room) {
    return 'starts';
  }
  if (room) {
    return seated ? seatedLevel(fit.days) : 'taken';
  }
  const unsure = fit.days.some((day) => day.problem && OPEN_QUESTIONS.includes(day.problem.reason));
  return unsure ? 'unknown' : 'none';
}

interface Standing {
  fits: Map<string, ChildFit>;
  /** Families who go ahead on ties (siblings first, when that is the setting). */
  priority: Set<string>;
}

/**
 * Waiting entries in automatic order: how well they fit the routes, then the school whose children
 * fill the most seats, then families with priority, then the oldest lead.
 */
export function automaticOrder<T extends EntryRow>(entries: T[], standing: Standing): T[] {
  const level = (entry: T) => FIT_LEVELS.indexOf(fitLevel(standing.fits.get(entry.id)));
  const seated = new Map<string, number>();
  for (const entry of entries) {
    const key = placeKey(entry);
    if (key && standing.fits.get(entry.id)?.days.some((day) => day.seat)) {
      seated.set(key, (seated.get(key) ?? 0) + 1);
    }
  }
  const school = (entry: T) => seated.get(placeKey(entry) ?? '') ?? 0;
  const first = (entry: T) => (standing.priority.has(entry.id) ? 0 : 1);
  return entries
    .filter((entry) => entry.status === 'waiting')
    .sort(
      (a, b) =>
        level(a) - level(b) ||
        school(b) - school(a) ||
        first(a) - first(b) ||
        a.waitlisted_on.localeCompare(b.waitlisted_on) ||
        a.created_at.localeCompare(b.created_at) ||
        a.id.localeCompare(b.id)
    );
}

/**
 * The automatic order with the entries moved by hand put at their numbers.
 */
export function withMoved<T extends EntryRow>(ordered: T[]): T[] {
  const result = ordered.filter((entry) => entry.manual_position === null);
  const moved = ordered
    .filter((entry) => entry.manual_position !== null)
    .sort((a, b) => (a.manual_position ?? 0) - (b.manual_position ?? 0));
  for (const entry of moved) {
    result.splice((entry.manual_position ?? 1) - 1, 0, entry);
  }
  return result;
}

/** Each entry's number in the list, from 1. */
export const numbered = (entries: { id: string }[]) =>
  new Map(entries.map((entry, index) => [entry.id, index + 1]));
