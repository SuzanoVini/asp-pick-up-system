'use client';

import { format, parseISO } from 'date-fns';
import { WEEKDAYS } from '@/asp/_lib/utils/weekdays';
import type { WaitlistData } from './page-data';
import { clock } from './plan/fit-text';
import type { Measured } from './plan/measure';

/** What a lookup did, in one or two sentences. */
export function measuredText(result: Measured): string {
  if (result.noKey) {
    return "Google Maps isn't connected, so no drive time could be looked up.";
  }
  const parts = [
    result.looked > 0
      ? `Looked up ${result.looked} drive ${result.looked === 1 ? 'time' : 'times'}.`
      : 'No new drive times.',
  ];
  if (result.failed > 0) {
    parts.push(
      `Google found no route for ${result.failed}: check that the school addresses are right.`
    );
  }
  if (result.limited) {
    parts.push("Today's Google limit is used up: try again tomorrow.");
  } else if (result.unanswered) {
    parts.push('Google Maps did not answer: try again in a moment.');
  } else if (result.left > 0) {
    parts.push(`${result.left} more needed: look up again.`);
  }
  if (result.unplaced > 0) {
    parts.push(
      `${result.unplaced} ${result.unplaced === 1 ? 'school is' : 'schools are'} not on the map: check the address.`
    );
  }
  return parts.join(' ');
}

/** How many open families can't be measured for want of something an owner fills in. */
export function blockedText(entries: Pick<WaitlistData['entries'][number], 'status' | 'fit'>[]) {
  const open = entries.filter((entry) => ['waiting', 'offered'].includes(entry.status));
  const noSchool = open.filter((entry) => !entry.fit).length;
  const noTime = open.filter((entry) =>
    entry.fit?.days.some((day) => day.problem?.reason === 'no-time')
  ).length;
  const total = noSchool + noTime;
  if (total === 0) {
    return null;
  }
  const parts = [
    noSchool > 0 ? `${noSchool} ${noSchool === 1 ? 'needs' : 'need'} a school picked` : '',
    noTime > 0
      ? `${noTime} ${noTime === 1 ? "needs its school's" : "need their school's"} dismissal time`
      : '',
  ].filter(Boolean);
  return `${total} ${total === 1 ? 'family' : 'families'} can't be measured yet: ${parts.join(', ')}.`;
}

function HowItWorks({ data }: { data: WaitlistData }) {
  const { plan, maps } = data;
  const dates = WEEKDAYS.flatMap((day) => {
    const date = plan.routeDates[day];
    return date ? [`${day} ${format(parseISO(date), 'MMM d')}`] : [];
  });
  return (
    <details className="mt-2 text-sm">
      <summary className="cursor-pointer text-[var(--navy)]">How positions are worked out</summary>
      <div className="mt-2 max-w-prose space-y-2 text-[var(--muted)]">
        <p>
          {data.future
            ? 'Each family is tried in the seats left for that year: everyone who has a seat, answered or not, keeps it, on the newest routes there are, on every weekday they asked for'
            : 'Each family is tried in the empty seats of the routes you run today, on every weekday they asked for'}{' '}
          ({dates.join(', ') || 'none yet'}). Everyone enrolled for a weekday keeps their seat, even
          if they were away on that date. A seat counts only if the van is still back by{' '}
          {clock(plan.deadline)} and no child waits too long at school. A route that is already
          later than that can take children who don't make it any later.
          {plan.assumed > 0 &&
            ` ${plan.assumed} weekly ${plan.assumed === 1 ? 'pickup was' : 'pickups were'} missing on those dates and counted on the van that usually takes the child.`}
        </p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>
            Families who fit every day come first, then some days, then those who need a van that
            isn't going out that day, then those who fit but whose seat goes to a family ahead, then
            those whose new school needs more children to start, then those that can't be told yet,
            then those with no room.
          </li>
          <li>Seats are given out so that as many children as possible can sign up.</li>
          <li>
            An enrolled child asking for more days or another school goes ahead of new families.
          </li>
          <li>Between equals, the school that fills the most seats goes first.</li>
          <li>
            Then children who were here before
            {data.siblingsFirst && ', and families with a child already enrolled'}.
          </li>
          <li>Then the family added first.</li>
        </ol>
        <p>
          Offered families keep their seats. A family you move up chooses seats before the rest. A
          school not picked up from yet needs {plan.minimum} children to start, counting those
          already enrolled. Drive times are for normal traffic
          {maps.padding > 0 ? `, plus ${maps.padding}%` : ', with nothing added for rush hour'}. The
          class time, minimums, traffic and tie rule are in the settings.
        </p>
      </div>
    </details>
  );
}

/** What only an owner can put right, beyond looking up drive times; null when nothing is left. */
function notesText({ entries, plan: { unseated } }: WaitlistData): string | null {
  const pickups = unseated === 1 ? 'pickup' : 'pickups';
  const unrouted =
    unseated > 0
      ? `${unseated} weekly ${pickups} of enrolled children aren't on any route yet: put them on one so their seats count.`
      : null;
  return [blockedText(entries), unrouted].filter(Boolean).join(' ') || null;
}

interface RouteStatusProps {
  data: WaitlistData;
  looking: boolean;
  message: string;
  onLookUp: () => void;
}

/** Whether the positions rest on complete drive times, and today's Google Maps use. */
export function RouteStatus({ data, looking, message, onLookUp }: RouteStatusProps) {
  const { plan, maps } = data;
  const unplaced = plan.unlocated.length + (plan.gymLocated ? 0 : 1);
  const incomplete = plan.missing.length > 0 || unplaced > 0;
  const blocked = notesText(data);
  const state = () => {
    if (!maps.connected && incomplete) {
      return "Google Maps isn't connected, so some routes can't be measured.";
    }
    if (!plan.gymLocated) {
      return "The gym isn't on the map yet. Check the route start address in Settings.";
    }
    if (Object.keys(plan.routeDates).length === 0) {
      return 'No routes yet, so nobody can be measured. Create a route for a weekday first.';
    }
    if (plan.missing.length > 0) {
      return `${plan.missing.length} drive times missing. Positions may change once they are looked up.`;
    }
    return unplaced > 0
      ? `${unplaced} ${unplaced === 1 ? 'school is' : 'schools are'} not on the map yet.`
      : (blocked ?? 'Every drive time needed is measured.');
  };
  return (
    <section aria-label="Drive times" className="card mb-4 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm" aria-live="polite">
          {looking ? 'Looking up drive times…' : message || state()}
          {!looking && blocked && (message || incomplete) && ` ${blocked}`}
        </p>
        <div className="flex items-center gap-3">
          <span className="num text-xs text-[var(--muted)]">
            Google today: {maps.used.routes} of {maps.limit} drive times, {maps.used.geocoding} of{' '}
            {maps.limit} addresses
          </span>
          {incomplete && maps.connected && (
            <button
              type="button"
              disabled={looking}
              onClick={onLookUp}
              className="btn btn-secondary"
            >
              Look up now
            </button>
          )}
        </div>
      </div>
      <HowItWorks data={data} />
    </section>
  );
}
