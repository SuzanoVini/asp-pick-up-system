import { format, parseISO } from 'date-fns';
import type { DayOfWeek } from '@/asp/_lib/engine/types';
import type { Row } from '@/asp/_lib/supabase/types';
import { yearName } from '@/asp/_lib/utils/school-year';
import { WEEKDAYS } from '@/asp/_lib/utils/weekdays';

export interface Item {
  id: string;
  title: string;
  done: boolean;
  /** What is still open, or what it stands at. */
  detail: string;
  link?: { href: string; label: string };
}

type Enrollment = Pick<
  Row<'asp_enrollments'>,
  | 'student_id'
  | 'school_id'
  | 'status'
  | 'reply_by'
  | 'renewed_from'
  | 'paperwork_done_on'
  | 'contract_days'
  | 'drop_off_days'
  | 'uses_home_drop_off'
> & { asp_students: { name: string } | null };

export interface OpeningRows {
  year: Pick<
    Row<'asp_school_years'>,
    'id' | 'starts_on' | 'ends_on' | 'dates_confirmed' | 'renewals_opened_on' | 'base_week'
  >;
  today: string;
  /** The year's enrollments, cancelled ones too. */
  enrollments: Enrollment[];
  schools: { id: string; name: string }[];
  yearSchools: Row<'asp_school_year_schools'>[];
  rules: Pick<
    Row<'asp_calendar_rules'>,
    'rule_type' | 'target_school_id' | 'start_date' | 'end_date' | 'is_active' | 'to_confirm'
  >[];
  /** In use on the first day. */
  vans: Pick<Row<'asp_vehicles'>, 'name' | 'kids_seats' | 'booster_seats' | 'is_walking'>[];
  staff: Pick<Row<'asp_staff'>, 'capabilities' | 'standing_days'>[];
  /** Vans that go out, by weekday. */
  vansOut: Partial<Record<DayOfWeek, number>>;
  /** Whether there are routes to begin with: the year's own, or those of the week chosen. */
  hasRoutes: boolean;
  promises: string[];
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const longDate = (date: string) => format(parseISO(date), 'MMMM d, yyyy');
const names = (list: string[]) => [...list].sort((a, b) => a.localeCompare(b)).join(', ');

/** Children who are coming, or may be. */
export const ridersOf = (rows: Pick<OpeningRows, 'enrollments'>) =>
  rows.enrollments.filter((row) => row.status !== 'cancelled');

function familyItems({ year, enrollments, today }: OpeningRows): Item[] {
  const query = `?year=${year.starts_on.slice(0, 4)}`;
  const link = { href: `/asp/renewals${query}`, label: 'Renewals' };
  const waiting = enrollments.filter((row) => row.status === 'pending');
  const late = waiting.filter((row) => row.reply_by && row.reply_by < today).length;
  const papers = enrollments.filter(
    (row) => row.status === 'active' && row.renewed_from && !row.paperwork_done_on
  );
  const open = `${count(waiting.length, 'family', 'families')} to answer${late ? `, ${late} overdue` : ''}`;
  return [
    {
      id: 'answers',
      title: 'Families have answered',
      done: year.renewals_opened_on !== null && waiting.length === 0,
      detail: year.renewals_opened_on ? open : `${yearName(year)} isn't started yet`,
      link,
    },
    {
      id: 'paperwork',
      title: 'Paperwork is in',
      done: papers.length === 0,
      detail: names(papers.map((row) => row.asp_students?.name ?? 'Child')),
      link,
    },
  ];
}

const OWN_DAYS_OFF = ['School-Specific Holiday', 'School Pro-D Day'];
const SHARED_DAYS_OFF = ['District-Wide Break', 'District Pro-D Day'];

/** The schools children ride from whose days off nobody entered, or marked as none. */
export function withoutDaysOff(rows: OpeningRows) {
  const { year, rules, yearSchools } = rows;
  const inYear = rules.filter(
    (rule) => rule.is_active && rule.start_date <= year.ends_on && rule.end_date >= year.starts_on
  );
  const known = new Set([
    ...inYear.filter((r) => OWN_DAYS_OFF.includes(r.rule_type)).map((r) => r.target_school_id),
    ...yearSchools
      .filter((row) => row.school_year_id === year.id && row.no_days_off)
      .map((row) => row.school_id),
  ]);
  return {
    shared: inYear.some((rule) => SHARED_DAYS_OFF.includes(rule.rule_type)),
    schools: servedSchools(rows).filter(({ id }) => !known.has(id)),
  };
}

function servedSchools(rows: OpeningRows) {
  const used = new Set(ridersOf(rows).map((row) => row.school_id));
  return rows.schools
    .filter(({ id }) => used.has(id))
    .map(({ id, name }) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function schoolItems(rows: OpeningRows): Item[] {
  const { year, yearSchools } = rows;
  const own = new Map(
    yearSchools.filter((row) => row.school_year_id === year.id).map((row) => [row.school_id, row])
  );
  const served = servedSchools(rows);
  const unconfirmed = served.filter(({ id }) => !own.get(id)?.confirmed_on);
  const stopped = served.filter(({ id }) => own.get(id)?.service === 'stop');
  const off = withoutDaysOff(rows);
  const missing = [...(off.shared ? [] : ['the district']), ...off.schools.map(({ name }) => name)];
  const items: Item[] = [
    {
      id: 'times',
      title: 'School times are confirmed',
      done: unconfirmed.length === 0,
      detail: names(unconfirmed.map(({ name }) => name)),
      link: { href: `/asp/schools?year=${year.starts_on.slice(0, 4)}`, label: 'Schools' },
    },
    {
      id: 'days-off',
      title: 'Days off are entered',
      done: missing.length === 0,
      detail: `Missing for ${missing.join(', ')}`,
      link: { href: '/asp/calendar-rules', label: 'Calendar Rules' },
    },
  ];
  if (stopped.length > 0) {
    items.push({
      id: 'stopped',
      title: 'Children at a school you stop serving',
      done: false,
      detail: names(
        ridersOf(rows)
          .filter((row) => stopped.some(({ id }) => id === row.school_id))
          .map((row) => row.asp_students?.name ?? 'Child')
      ),
    });
  }
  return items;
}

/** Weekdays with fewer drivers on their usual days than vans going out. */
function shortOfDrivers({ staff, vansOut }: OpeningRows) {
  const drivers = staff.filter((person) => person.capabilities.includes('driver'));
  return WEEKDAYS.flatMap((day) => {
    const free = drivers.filter((person) => person.standing_days.includes(day)).length;
    const need = vansOut[day] ?? 0;
    return free < need ? [`${day}: ${free} for ${count(need, 'van')}`] : [];
  });
}

function routeItems(rows: OpeningRows): Item[] {
  const { year, vans, promises, hasRoutes } = rows;
  const driving = vans.filter((van) => !van.is_walking);
  const short = shortOfDrivers(rows);
  return [
    {
      id: 'first-week',
      title: 'The first week has routes to start from',
      done: hasRoutes,
      detail: year.base_week
        ? 'The week chosen below has no routes'
        : 'Choose the week to copy below, or the last sheets of the year before are used',
      link: { href: `/asp/route-management?date=${year.starts_on}`, label: 'First day' },
    },
    {
      id: 'vans',
      title: 'Vans are ready',
      done: driving.length > 0,
      detail:
        driving
          .map((van) => `${van.name}: ${van.kids_seats} seats, ${van.booster_seats} boosters`)
          .join('. ') || 'No van is in use on the first day',
      link: { href: '/asp/vehicles', label: 'Vehicles' },
    },
    {
      id: 'drivers',
      title: 'Every weekday has drivers',
      done: short.length === 0,
      detail: short.join('. '),
      link: { href: '/asp/staff', label: 'Staff' },
    },
    {
      id: 'promises',
      title: 'Every place promised still fits',
      done: promises.length === 0,
      detail: promises.join(' '),
      link: { href: `/asp/waitlist?year=${year.starts_on.slice(0, 4)}`, label: 'Waitlist' },
    },
  ];
}

/** Everything to settle before a school year's first pickup, in the order it is usually done. */
export function checklist(rows: OpeningRows): Item[] {
  const { year } = rows;
  return [
    {
      id: 'dates',
      title: 'First and last day are confirmed',
      done: year.dates_confirmed,
      detail: `${longDate(year.starts_on)} to ${longDate(year.ends_on)}. Change them at the bottom`,
    },
    ...familyItems(rows),
    ...schoolItems(rows),
    ...routeItems(rows),
  ];
}

/** How many children go home by van each weekday: nothing checks that those seats are enough. */
export function homeByVan(rows: Pick<OpeningRows, 'enrollments'>) {
  const home = ridersOf(rows).filter((row) => row.uses_home_drop_off);
  return WEEKDAYS.map((day) => ({
    day,
    children: new Set(
      home
        .filter((row) => row.contract_days.includes(day) || row.drop_off_days.includes(day))
        .map((row) => row.student_id)
    ).size,
  }));
}
