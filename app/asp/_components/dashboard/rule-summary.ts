import { format, parseISO } from 'date-fns';
import { ATTENDANCE_LABELS } from '@/asp/_components/ui/StatusBadge';
import { isInDates, isOffWeek, isOnWeekday, isTarget, parseSwitch } from '@/asp/_lib/engine/rules';
import type { AttendanceStatus, CalendarRule, DayOfWeek, RuleType } from '@/asp/_lib/engine/types';
import { formatTime } from '@/asp/_lib/utils/times';

const DAY_NAMES: Record<DayOfWeek, string> = {
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
};

const CLOSURES: Partial<Record<RuleType, string>> = {
  'District-Wide Break': 'Break',
  'District Pro-D Day': 'Pro-D day',
  'School-Specific Holiday': 'School holiday',
  'School Pro-D Day': 'School Pro-D day',
};

const day = (date: string) => format(parseISO(date), 'MMM d');

/** "today only", "on Thu, Dec 17", "from Dec 21 to Jan 4". */
function span(rule: CalendarRule, today: string): string {
  if (rule.startDate === rule.endDate) {
    return rule.startDate === today
      ? 'today only'
      : `on ${format(parseISO(rule.startDate), 'EEE, MMM d')}`;
  }
  return `from ${day(rule.startDate)} to ${day(rule.endDate)}`;
}

/** "Mondays", "Mondays and Wednesdays" ("Monday" one at a time), or nothing when every day counts. */
function weekdays(days: DayOfWeek[] | null, plural = true): string {
  const names = (days ?? []).map((item) => `${DAY_NAMES[item]}${plural ? 's' : ''}`);
  return names.length > 1
    ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
    : (names[0] ?? '');
}

interface Said {
  rule: CalendarRule;
  date: string;
  today: string;
  /** "Mondays", or "" for every day. */
  on: string;
  /** The days and dates together: "Mondays, from Dec 1 to Jan 4". */
  when: string;
}

const SAY: Partial<Record<RuleType, (said: Said) => string>> = {
  'Student Recurring Schedule': ({ rule, today, on }) =>
    on ? `Absent ${on} until ${day(rule.endDate)}` : `Absent ${span(rule, today)}`,
  'Temporary Day Switch': ({ rule, today }) => {
    const moved = parseSwitch(rule.switchFromTo);
    const days = moved ? `${DAY_NAMES[moved.from]} moved to ${DAY_NAMES[moved.to]}` : 'Day moved';
    return `${days} ${span(rule, today)}`;
  },
  'Extra Pickup Day': ({ when }) => `Extra pick-up ${when}`,
  'Early Dismissal': ({ rule, when }) => {
    const time = formatTime(rule.earlyDismissalTime);
    return `Early pick-up${time ? ` at ${time}` : ''} ${when}`;
  },
};

/** A rule in a few plain words, as it stands on the date shown. */
export function describeRule(rule: CalendarRule, date: string, today: string): string {
  const on = weekdays(rule.daysOfWeek);
  const when = on ? `${on}, ${span(rule, today)}` : span(rule, today);
  const closure = CLOSURES[rule.ruleType];
  if (closure) {
    return `${closure}, closed ${when}`;
  }
  return SAY[rule.ruleType]?.({ rule, date, today, on, when }) ?? `Absent ${when}`;
}

/** One day of the week shown, as the engine worked it out for this child. */
export interface DayFacts {
  date: string;
  /** The schedule's own status that day, before absences, closures and hand changes. */
  scheduled: AttendanceStatus;
  /** Rules the engine used that day. */
  applied: string[];
  /** The status the engine gave that day. */
  status: AttendanceStatus;
  setByHand: boolean;
}

/** An absence that only ever met extra days: those days are simply not pick-up days again (N). */
function cancelsExtra(rule: CalendarRule, week: DayFacts[]): boolean {
  const used = week.filter((day) => day.applied.includes(rule.id));
  return (
    !CLOSURES[rule.ruleType] &&
    rule.ruleType !== 'Extra Pickup Day' &&
    used.length > 0 &&
    used.every((day) => day.scheduled === 'E' && day.status === 'N')
  );
}

/** An extra pick-up whose every day this week was cancelled: the cancelling rule says so already. */
function wasCancelled(rule: CalendarRule, week: DayFacts[]): boolean {
  const used = week.filter((day) => day.applied.includes(rule.id));
  return rule.ruleType === 'Extra Pickup Day' && used.every((day) => day.status === 'N');
}

const short = (date: string) => format(parseISO(date), 'EEE');

/**
 * An every-other-week rule, from the days it really covers this week: weeks are 7-day blocks from
 * the rule's start, so the block can turn mid-week.
 */
function everyOtherWeek(rule: CalendarRule, covered: DayFacts[]): string {
  const absent = covered.filter((day) => isOffWeek(rule, day.date)).map((day) => short(day.date));
  const present = covered.filter((day) => !isOffWeek(rule, day.date)).map((day) => short(day.date));
  const every = rule.daysOfWeek?.length
    ? `every other ${weekdays(rule.daysOfWeek, false)}`
    : 'every other week';
  if (absent.length === 0 || present.length === 0) {
    return `${absent.length ? 'Absent' : 'Present'} this week - ${every}`;
  }
  return `Absent ${absent.join(', ')}, present ${present.join(', ')} - ${every}`;
}

/**
 * What changed this child's week, in plain words: the rules the engine applied, every-other-week
 * rules on the days they cover, and a status set by hand on the day shown.
 */
export function summarizeChild(input: {
  child: { id: string; schoolId: string };
  rules: CalendarRule[];
  week: DayFacts[];
  date: string;
  today: string;
  setByHand: AttendanceStatus | null;
}): string[] {
  const { child, rules, week, date, today, setByHand } = input;
  const applied = new Set(week.flatMap((day) => day.applied));
  const lines: string[] = [];
  for (const rule of [...rules].sort((a, b) => a.startDate.localeCompare(b.startDate))) {
    if (rule.ruleType === 'Attends Every Other Week') {
      // Days the rule decides: in its dates and weekdays, scheduled, and not set by hand.
      const covered = week.filter(
        (day) =>
          isTarget(rule, child) &&
          isInDates(rule, day.date) &&
          isOnWeekday(rule, day.date) &&
          (day.scheduled === 'P' || day.scheduled === 'D') &&
          !day.setByHand
      );
      if (covered.length > 0) {
        lines.push(everyOtherWeek(rule, covered));
      }
    } else if (applied.has(rule.id) && !wasCancelled(rule, week)) {
      lines.push(
        cancelsExtra(rule, week)
          ? `Extra pick-up cancelled ${span(rule, today)}`
          : describeRule(rule, date, today)
      );
    }
  }
  if (setByHand) {
    const when = date === today ? 'today' : `on ${format(parseISO(date), 'EEE, MMM d')}`;
    lines.unshift(`${ATTENDANCE_LABELS[setByHand]} ${when}, set by hand`);
  }
  return lines;
}
