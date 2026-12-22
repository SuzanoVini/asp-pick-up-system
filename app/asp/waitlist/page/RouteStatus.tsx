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
          Each family is tried on the latest route of every weekday they asked for (
          {dates.join(', ') || 'none yet'}). A seat counts only if every van is still back by{' '}
          {clock(plan.deadline)} and no child waits too long at school.
        </p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>
            Families who fit every day come first, then some days, then those whose new school needs
            more children to start, then those that can't be told yet, then those with no room.
          </li>
          <li>Between equals, the school that fills the most seats goes first.</li>
          {data.siblingsFirst && <li>Then families with a child already enrolled.</li>}
          <li>Then the family added first.</li>
        </ol>
        <p>
          Offered families keep their seats. A family you move up chooses seats before the rest. A
          new school needs {plan.minimum} children. Drive times are for normal traffic
          {maps.padding > 0 ? `, plus ${maps.padding}%` : ', with nothing added for rush hour'}. You
          can change all of this in the settings.
        </p>
      </div>
    </details>
  );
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
      : 'Every drive time needed is measured.';
  };
  return (
    <section aria-label="Drive times" className="card mb-4 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm" aria-live="polite">
          {looking ? 'Looking up drive times…' : message || state()}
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
