import { weekdayOf } from '@/asp/_lib/utils/dates';
import type {
  AttendanceSettings,
  AttendanceStatus,
  CalendarRule,
  School,
  Student,
  TargetType,
} from './types';

interface DismissalInput {
  date: string;
  status: AttendanceStatus;
  student: Student;
  school: School | undefined;
  settings: AttendanceSettings;
  /** Early dismissal rules that apply to this child today. */
  earlyDismissals: CalendarRule[];
  manualTime: string | null;
  /** The school finishes early every week on this weekday, at its own time for the day. */
  finishesEarly?: boolean;
}

function firstTime(...times: (string | null | undefined)[]): string | null {
  return times.find(Boolean)?.slice(0, 5) ?? null;
}

function earlyTime({ student, school, settings, earlyDismissals }: DismissalInput) {
  const fromRule = (target: TargetType) =>
    earlyDismissals.find((rule) => rule.targetType === target && rule.earlyDismissalTime)
      ?.earlyDismissalTime;
  return firstTime(
    fromRule('student'),
    student.earlyDismissalTime,
    fromRule('school'),
    fromRule('all'),
    school?.earlyDismissalTime,
    settings.defaultEarlyDismissalTime
  );
}

function regularTime({ date, student, school, settings }: DismissalInput) {
  const weekday = weekdayOf(date);
  const special = weekday && school?.weekdayDismissalTimes[weekday];
  const own = student.dismissalTime;
  const preferred = settings.specialTimeWins === 'school' ? [special, own] : [own, special];
  return firstTime(...preferred, school?.standardDismissalTime, settings.defaultDismissalTime);
}

/** When to collect the child. The one place this is decided. */
export function resolveDismissalTime(input: DismissalInput): string | null {
  if (input.status === 'A' || input.status === 'N') {
    return null;
  }
  // An early dismissal from a rule (or set by hand) uses the early time; the school's own early
  // weekday uses its time for that day.
  const isWeeklyEarly = input.finishesEarly && input.earlyDismissals.length === 0;
  const early = input.status === 'ED' && !isWeeklyEarly;
  return firstTime(input.manualTime, early ? earlyTime(input) : regularTime(input));
}
