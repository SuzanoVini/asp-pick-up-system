import { formatTime } from '@/asp/_lib/utils/times';
import type { DayFit } from './fits';

/** Minutes after midnight as 3:31 PM. */
export function clock(minutes: number): string {
  const whole = Math.ceil(minutes);
  const two = (n: number) => String(n).padStart(2, '0');
  return formatTime(`${two(Math.floor(whole / 60))}:${two(whole % 60)}`);
}

const REASONS = {
  stopped: 'You decided to stop going to this school',
  seats: 'No seat left on any van',
  booster: 'No booster seat left',
  'birth-date': 'Add the birth date: only seats without a booster are left',
  'no-route': 'No route for this weekday yet',
  'no-time': "The school's dismissal time is missing",
  unknown: 'Drive times not looked up yet',
};

/** Why a day doesn't work, in plain words; empty when it does. */
export function problemText({ problem, alone }: DayFit): string {
  if (alone) {
    return 'There is room, but families ahead take it';
  }
  if (!problem) {
    return '';
  }
  if (!('by' in problem)) {
    return REASONS[problem.reason];
  }
  // Nobody asks about a school that far: the address was most likely found in another town.
  if (problem.by > 60) {
    return "More than an hour too far: check the school's address";
  }
  const by = `${problem.atLeast ? 'at least ' : ''}${Math.ceil(problem.by)} min`;
  return problem.reason === 'late'
    ? `Back at the gym ${by} too late`
    : `A child would wait ${by} too long at school`;
}
