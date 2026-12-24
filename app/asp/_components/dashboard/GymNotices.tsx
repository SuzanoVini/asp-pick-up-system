import { format, parseISO } from 'date-fns';
import Link from 'next/link';
import type { GymNotice } from '@/asp/_lib/supabase/gym';

const TEXT: Record<GymNotice['kind'], (date: string, passed: boolean) => string> = {
  leaving: (date) =>
    `cancelled at the gym for ${date}. Stays on the routes until Zen Planner drops them, so an undone cancellation costs no pick-up.`,
  ended: (date, passed) =>
    passed
      ? `left the program. Last day was ${date}.`
      : `is leaving. Last day is ${date}, then the seat opens.`,
  unsure: (date) =>
    `was cancelled for ${date} but is still active in Zen Planner, so stays on the routes. Undone, or not dropped yet.`,
  returned: () => 'is staying: the cancellation was undone. Back on the usual days.',
  before_start: (date) => `starts on ${date} but has cancelled at the gym. Check with the family.`,
  dropped: (date) =>
    `was dropped in Zen Planner on ${date} with no cancellation, so stays on the routes. Check with the family.`,
  not_linked: () => "isn't linked to a gym member, so a gym cancellation won't reach them.",
  signed_up: (date) => `signed up for the After School Program on ${date} and isn't here yet.`,
  signup_added: (date) =>
    `was added to the gym app's Sign-ups on ${date}. The first payment date is still to fill in there.`,
  same_child: () =>
    'have the same birth date and nearly the same name. If they are one child, delete one of them.',
};

/** What the gym app says about these children. Nothing is shown when there is nothing to say. */
export function GymNotices({ notices, today }: { notices: GymNotice[]; today: string }) {
  if (notices.length === 0) {
    return null;
  }
  return (
    <section className="card mb-6 p-4" aria-label="From the gym app">
      <h2 className="mb-2 text-base">From the gym app</h2>
      <ul className="space-y-1.5 text-sm">
        {notices.map(({ kind, student_id, name, on_date }) => (
          <li key={`${kind}-${student_id ?? name}-${on_date}`}>
            <Link
              href={kind === 'signed_up' ? '/asp/students' : `/asp/students?child=${student_id}`}
              className="font-medium text-[var(--accent)] hover:underline"
            >
              {name}
            </Link>{' '}
            {TEXT[kind](
              on_date ? format(parseISO(on_date), 'EEE, MMM d') : '',
              Boolean(on_date && on_date < today)
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
