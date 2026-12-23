import type { ChildFit } from './fits';
import type { PlanInputs, planFrom } from './load-plan';

type Plan = ReturnType<typeof planFrom>['plan'];
type Enrolled = PlanInputs['enrolled'];

/** What would make room for a family that has none, or not on every day. */
export type Later =
  /** Someone's last day passes. */
  | { kind: 'opens'; after: string; fit: ChildFit }
  /** Some of the families who haven't answered don't renew. */
  | { kind: 'renew'; fit: ChildFit }
  /** Their own old seat, which they give up for the one they ask for. */
  | { kind: 'swap'; fit: ChildFit };

/** The days with a seat now. None while the school still needs more children to start. */
export const daysWithSeat = (fit: ChildFit | null | undefined): string[] =>
  !fit || fit.waitsForSchool ? [] : fit.days.filter((day) => day.seat).map(({ day }) => day);

const seatedDays = (fit: ChildFit | null | undefined) => daysWithSeat(fit).length;

// ponytail: only the next three last days are tried. Later ones matter to nobody deciding today.
const DATES = 3;

/**
 * For each open family without a seat on every day, the first thing that gives them more days:
 * giving up their old seat, then a seat that opens on a date, then families who don't renew.
 */
export function outlook(
  { entries, enrolled, year }: Pick<PlanInputs, 'entries' | 'enrolled' | 'year'>,
  now: Pick<Plan, 'fits'>,
  planWith: (enrolled: Enrolled) => Pick<Plan, 'fits'>
): Record<string, Later> {
  const short = entries.filter(
    (entry) =>
      ['waiting', 'offered'].includes(entry.status) &&
      now.fits[entry.id] &&
      seatedDays(now.fits[entry.id]) < (now.fits[entry.id]?.days.length ?? 0)
  );
  const found: Record<string, Later> = {};
  const improve = (enrolledThen: Enrolled, of: typeof short, make: (fit: ChildFit) => Later) => {
    const open = of.filter((entry) => !found[entry.id]);
    if (open.length === 0 || enrolledThen.length === enrolled.length) {
      return;
    }
    const { fits } = planWith(enrolledThen);
    for (const entry of open) {
      const fit = fits[entry.id];
      if (fit && seatedDays(fit) > seatedDays(now.fits[entry.id])) {
        found[entry.id] = make(fit);
      }
    }
  };

  for (const entry of short) {
    const own = enrolled.filter((row) => row.student_id === entry.student_id);
    if (entry.wanted_days && own.some((row) => row.school_id !== entry.school_id)) {
      improve(
        enrolled.filter((row) => row.student_id !== entry.student_id),
        [entry],
        (fit) => ({ kind: 'swap', fit })
      );
    }
  }
  const ends = [...new Set(enrolled.map((row) => row.end_date))]
    .filter((date) => date < year.ends_on)
    .sort()
    .slice(0, DATES);
  for (const after of ends) {
    improve(
      enrolled.filter((row) => row.end_date > after),
      short,
      (fit) => ({ kind: 'opens', after, fit })
    );
  }
  improve(
    enrolled.filter((row) => row.status !== 'pending'),
    short,
    (fit) => ({ kind: 'renew', fit })
  );
  return found;
}

/** What an entry is judged by: today's seats, or a request's seats once the child's own is given up. */
export function judged<E extends { id: string }>(
  entry: E & Pick<PlanInputs['entries'][number], 'status' | 'wanted_days'>,
  inputs: PlanInputs,
  {
    now,
    planWith,
  }: { now: Pick<Plan, 'fits'>; planWith: (enrolled: Enrolled) => Pick<Plan, 'fits'> }
): ChildFit | undefined {
  const own = inputs.entries.filter(({ id }) => id === entry.id);
  const later = entry.wanted_days && outlook({ ...inputs, entries: own }, now, planWith)[entry.id];
  return later && later.kind === 'swap' ? later.fit : now.fits[entry.id];
}

/** The unanswered families whose seat alone would give this one all the days it is short of. */
export function whoseSeat(
  entryId: string,
  enrolled: Enrolled,
  planWith: (enrolled: Enrolled) => Pick<Plan, 'fits'>
): string[] {
  const unanswered = [
    ...new Map(
      enrolled.filter((row) => row.status === 'pending').map((row) => [row.student_id, row.name])
    ),
  ];
  return unanswered.flatMap(([student, name]) => {
    const fit = planWith(enrolled.filter((row) => row.student_id !== student)).fits[entryId];
    return fit && seatedDays(fit) === fit.days.length ? [name] : [];
  });
}
