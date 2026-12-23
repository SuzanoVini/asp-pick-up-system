import { checklist, homeByVan, type OpeningRows } from '../checklist';

const child = (id: string, over: object = {}) => ({
  student_id: id,
  school_id: 'a',
  status: 'active' as const,
  reply_by: null,
  renewed_from: null,
  paperwork_done_on: null,
  contract_days: ['Mon'],
  drop_off_days: [],
  uses_home_drop_off: false,
  asp_students: { name: `Kid ${id}` },
  ...over,
});
const yearSchool = (id: string, over: object = {}) =>
  ({
    school_year_id: 'y',
    school_id: id,
    confirmed_on: '2027-06-01',
    service: 'automatic',
    no_days_off: true,
    ...over,
  }) as unknown as OpeningRows['yearSchools'][number];
const rule = (over: object = {}) => ({
  rule_type: 'District-Wide Break' as const,
  target_school_id: null,
  start_date: '2027-12-20',
  end_date: '2027-12-31',
  is_active: true,
  to_confirm: false,
  ...over,
});

const READY: OpeningRows = {
  year: {
    id: 'y',
    starts_on: '2027-09-07',
    ends_on: '2028-06-30',
    dates_confirmed: true,
    renewals_opened_on: '2027-04-10',
    base_week: '2027-05-10',
  },
  today: '2027-08-20',
  enrollments: [child('1')],
  schools: [
    { id: 'a', name: 'School A' },
    { id: 'b', name: 'School B' },
  ],
  yearSchools: [yearSchool('a')],
  rules: [rule()],
  vans: [{ name: 'Van', kids_seats: 6, booster_seats: 2, is_walking: false }],
  staff: [{ capabilities: ['driver'], standing_days: ['Mon'] }],
  vansOut: { Mon: 1 },
  hasRoutes: true,
  promises: [],
};
const open = (over: Partial<OpeningRows> = {}) =>
  checklist({ ...READY, ...over })
    .filter((item) => !item.done)
    .map(({ id, detail }) => `${id}: ${detail}`);

it('has nothing left when everything is settled', () => {
  expect(open()).toEqual([]);
});

it('names families still to answer, the overdue ones, and missing paperwork', () => {
  const enrollments = [
    child('1', { renewed_from: 'x' }),
    child('2', { status: 'pending', reply_by: '2027-06-15' }),
    child('3', { status: 'cancelled', renewed_from: 'x' }),
  ];
  expect(open({ enrollments })).toEqual([
    'answers: 1 family to answer, 1 overdue',
    'paperwork: Kid 1',
  ]);
});

it('asks for the times and days off only of schools with children', () => {
  expect(open({ yearSchools: [], rules: [] })).toEqual([
    'times: School A',
    'days-off: Missing for the district, School A',
  ]);
  const own = rule({ rule_type: 'School Pro-D Day', target_school_id: 'a' });
  const unmarked = [yearSchool('a', { no_days_off: false })];
  expect(open({ yearSchools: unmarked, rules: [rule(), own] })).toEqual([]);
  // Last year's don't count.
  const old = { ...own, start_date: '2027-02-01', end_date: '2027-02-01' };
  expect(open({ yearSchools: unmarked, rules: [rule(), old] })).toHaveLength(1);
});

it('wants a first week that has routes', () => {
  expect(open({ hasRoutes: false })).toEqual(['first-week: The week chosen below has no routes']);
});

it('lists the children of a school that is dropped', () => {
  expect(open({ yearSchools: [yearSchool('a', { service: 'stop' })] })).toEqual(['stopped: Kid 1']);
});

it('finds weekdays with more vans than drivers', () => {
  expect(open({ vansOut: { Mon: 2, Tue: 1 } })).toEqual([
    'drivers: Mon: 1 for 2 vans. Tue: 0 for 1 van',
  ]);
});

it('counts the children going home by van once a day', () => {
  const enrollments = [child('1', { uses_home_drop_off: true, drop_off_days: ['Mon', 'Fri'] })];
  expect(homeByVan({ enrollments }).filter(({ children }) => children > 0)).toEqual([
    { day: 'Mon', children: 1 },
    { day: 'Fri', children: 1 },
  ]);
});
