import { format, parseISO } from 'date-fns';
import { daysBetween } from '@/asp/_lib/utils/dates';
import { yearName } from '@/asp/_lib/utils/school-year';

interface Year {
  starts_on: string;
  ends_on: string;
  renewals_opened_on: string | null;
}

export interface SeasonMessage {
  text: string;
  link: { href: string; label: string };
}

/** Next year is worth starting this many days before this one ends: early April for a June end. */
const START_EARLY = 90;
/** From here the opening checklist is what matters, until it is empty or the year is under way. */
const OPENING = { before: 60, after: 14 };

interface Season {
  today: string;
  year: Year;
  before: Year | undefined;
  /** Children asked about the year, or added to it. */
  answers: { status: string; reply_by: string | null }[];
  /** Families on the year's waitlist. */
  waiting: number;
}

/** Whether the checklist of a year is due. */
export const openingIsNear = (today: string, year: Year) => {
  const left = daysBetween(today, year.starts_on);
  return left <= OPENING.before && left >= -OPENING.after;
};

/** Whether to ask families yet, and how many have answered. */
function renewalMessage({ today, year, before, answers, waiting }: Season): SeasonMessage | null {
  const name = yearName(year);
  const href = `/asp/renewals?year=${year.starts_on.slice(0, 4)}`;
  if (!year.renewals_opened_on) {
    const soon =
      before && year.starts_on > today && daysBetween(today, before.ends_on) <= START_EARLY;
    return soon
      ? {
          text: `Time to ask families about ${name}: each child keeps a seat until they answer.`,
          link: { href, label: `Start ${name}` },
        }
      : null;
  }
  const open = answers.filter((row) => row.status === 'pending');
  const late = open.filter((row) => row.reply_by && row.reply_by < today).length;
  // In the summer it is the news, even once everyone has answered.
  const summer = today < year.starts_on && (!before || today > before.ends_on);
  if (open.length === 0 && !(summer && answers.length > 0)) {
    return null;
  }
  const overdue = late > 0 ? `, ${late} overdue` : '';
  const list = waiting > 0 ? ` ${waiting} waiting for a place.` : '';
  return {
    text: `${name}: ${answers.length - open.length} of ${answers.length} answers are in${overdue}.${list}`,
    link: { href, label: 'Renewals' },
  };
}

/** What the dashboard says about a coming school year; nothing while it is far away. */
export function seasonMessages(season: Season, openItems: number | null): SeasonMessage[] {
  const { year } = season;
  const renewals = renewalMessage(season);
  const messages = renewals ? [renewals] : [];
  if (openItems !== null) {
    const left = `${openItems} ${openItems === 1 ? 'thing' : 'things'} left to do for ${yearName(year)}, which starts on ${format(parseISO(year.starts_on), 'MMMM d')}.`;
    messages.push({
      text: openItems === 0 ? `Everything is ready for ${yearName(year)}.` : left,
      link: { href: `/asp/opening?year=${year.starts_on.slice(0, 4)}`, label: 'Checklist' },
    });
  }
  return messages;
}
