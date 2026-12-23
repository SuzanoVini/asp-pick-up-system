import { buildCacheKey } from '@/asp/_lib/services/distance/cache';
import { type PlanRules, planSchools } from '../plan-schools';

const at = { gym: { lat: 49.1, lng: -123.1 }, riv: { lat: 49.2, lng: -123.2 } };
const leg = (from: keyof typeof at, to: keyof typeof at, minutes: number) => {
  const key = buildCacheKey('google_maps', at[from], at[to], 'driving');
  return {
    origin_lat_lng: key.originLatLng,
    destination_lat_lng: key.destinationLatLng,
    duration_min: minutes,
  };
};
const rules: PlanRules = {
  today: '2026-12-18',
  boosterAge: 9,
  specialTimeWins: 'school',
  usualDays: ['Mon'],
  newSchoolMinimum: 3,
  classStart: '15:45',
  readyMinutes: 5,
  loadMinutesPerStop: 3,
  turnaroundMinutes: 5,
  maxWaitMinutes: 15,
  trafficPaddingPercent: 50,
  gym: at.gym,
};
const stop = {
  student_id: 'k1',
  school_id: 'riv',
  order_index: 1,
  dismissal_time_snapshot: '15:00',
};
const pupil = (student_id: string, more: object = {}) => ({
  student_id,
  school_id: 'riv',
  end_date: null,
  contract_days: ['Mon'],
  drop_off_days: [],
  date_of_birth: '2015-01-01',
  dismissal_time: null,
  ...more,
});
const plan = (date: string, stops = [stop]) => ({
  plan_date: date,
  asp_routes: [{ id: `r-${date}`, vehicle_id: 'van', run_number: 1, asp_route_stops: stops }],
});
const entry = (id: string, more: object) => ({
  id,
  status: 'waiting',
  waitlisted_on: '2026-11-01',
  created_at: `2026-11-01T00:00:${id.slice(-1)}0`,
  school_id: null,
  prospect_id: null,
  date_of_birth: '2015-01-01',
  intended_days: ['Mon'],
  offered_on: null,
  manual_position: null,
  ...more,
});

describe('the routes as they run now', () => {
  // One seat left on the route: it goes to the older lead.
  const rows = {
    entries: [
      entry('new', { school_id: 'riv', waitlisted_on: '2026-12-01' }),
      entry('old', { school_id: 'riv', waitlisted_on: '2026-10-01' }),
    ],
    schools: [
      {
        id: 'riv',
        name: 'School One',
        address: '1 Test Street',
        status: 'active',
        ...at.riv,
        standard_dismissal_time: '15:00',
        weekday_dismissal_times: {},
      },
    ],
    prospects: [],
    plans: [plan('2026-12-14')],
    vans: [
      {
        id: 'van',
        name: 'Van 1',
        kids_seats: 2,
        booster_seats: 0,
        is_walking: false,
        is_automatic: true,
      },
    ],
    cache: [leg('gym', 'riv', 10), leg('riv', 'gym', 10)],
    enrolled: [pupil('k1')],
  };

  const seated = (result: ReturnType<typeof planSchools>) =>
    Object.values(result.fits)
      .filter((fit) => fit.days.some((day) => day.seat))
      .map((fit) => fit.child);

  const school = (id: string, name: string) => ({ ...(rows.schools[0] as object), id, name });

  it('serves a listed school once a child enrolled from it is on a route', () => {
    const schools = [school('riv', 'School One'), school('other', 'School Two')];
    const own = { ...stop, student_id: 'o1', school_id: 'other' };
    const off = {
      ...rows,
      schools: schools as typeof rows.schools,
      plans: [plan('2026-12-14', [own])],
      enrolled: [pupil('o1', { school_id: 'other' })],
    };
    const before = planSchools(off, rules);
    expect(before.schools[0]).toMatchObject({ served: false, seatedCount: 0 });
    expect(before.schools[0]?.reason).toBe('Waiting for 1 more child');
    // Enrolled but on no route yet: not served, though they count towards the minimum.
    const away = { contract_days: ['Fri'] };
    const more = [...off.enrolled, pupil('k1', away), pupil('k2', away)];
    const enrolled = planSchools({ ...off, enrolled: more }, rules);
    expect(enrolled.schools[0]).toMatchObject({ served: false, enrolled: 2, seatedCount: 1 });
    // One of them comes on Mondays and is put on next week's route: served from that moment.
    const sent = [...more, pupil('k3')];
    const next = [plan('2026-12-21', [{ ...stop, student_id: 'k3' }, own]), ...off.plans];
    expect(planSchools({ ...off, enrolled: sent, plans: next }, rules).served).toContain('riv');
  });

  it('keeps the seat of an enrolled child who was away on the date of the route', () => {
    const both = { ...rows, enrolled: [pupil('k1'), pupil('k2')] };
    expect(seated(planSchools(both, rules))).toEqual([]);
    // Someone who came once, without a place on Mondays, leaves the seat free.
    const once = { ...rows, enrolled: [pupil('k1', { contract_days: ['Tue'] })] };
    expect(seated(planSchools(once, rules)).sort()).toEqual(['new', 'old']);
  });

  it('counts an enrolled child away that day on their usual van', () => {
    // k2 was only ever picked up on a Tuesday, by the other van.
    const tuesday = plan('2026-12-15', [{ ...stop, student_id: 'k2', school_id: 'two' }]);
    const other = {
      ...tuesday,
      asp_routes: tuesday.asp_routes.map((route) => ({ ...route, vehicle_id: 'van2' })),
    };
    const input = {
      ...rows,
      schools: [school('riv', 'School One'), school('two', 'School Two')] as typeof rows.schools,
      plans: [other, plan('2026-12-14')],
      vans: rows.vans.flatMap((van) => [van, { ...van, id: 'van2', name: 'Van 2' }]),
      enrolled: [pupil('k1'), pupil('k2', { school_id: 'two' })],
    };
    const result = planSchools(input, rules);
    expect(result).toMatchObject({ assumed: 1, unseated: 0 });
    expect(Object.keys(result.trips)).toContain('van2:1:Mon');
    // Never picked up by anyone: said out loud, not dropped.
    const never = planSchools({ ...input, plans: [plan('2026-12-14')] }, rules);
    expect(never).toMatchObject({ assumed: 0, unseated: 1 });
  });

  it("uses the school's own time for the day, or the child's, as the setting says", () => {
    // Let out at 2:00 on Mondays: a van that has to wait for them until 3:00 can't take the others.
    const early = rows.schools.map((s) => ({ ...s, weekday_dismissal_times: { Mon: '14:00' } }));
    const own = { ...rows, schools: early, enrolled: [pupil('k1', { dismissal_time: '15:00' })] };
    expect(seated(planSchools(own, rules))).toEqual(['old']);
    expect(seated(planSchools(own, { ...rules, specialTimeWins: 'student' }))).toEqual([]);
  });

  it('runs on the last route with children on it, not an empty or a later one', () => {
    const plans = [
      plan('2027-01-04', [stop, { ...stop, student_id: 'k9' }]),
      plan('2026-12-21', []),
      plan('2026-12-14'),
    ];
    const result = planSchools({ ...rows, plans }, { ...rules, today: '2026-12-22' });
    expect(result.routeDates).toEqual({ Mon: '2026-12-14' });
    expect(seated(result)).toEqual(['old']);
  });
});
