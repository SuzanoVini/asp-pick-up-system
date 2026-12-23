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

describe('planSchools', () => {
  const result = planSchools(
    {
      entries: [
        entry('e1', { school_id: 'riv' }),
        entry('e2', { prospect_id: 'p1' }),
        entry('e3', { prospect_id: 'p2' }),
        entry('e4', { prospect_id: 'p2' }),
        entry('e5', { prospect_id: 'p2' }),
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
      prospects: [
        {
          id: 'p1',
          name: 'School p1',
          address: '2 Test Street',
          ...at.riv,
          dismissal_time: '15:00',
        },
        {
          id: 'p2',
          name: 'School p2',
          address: '2 Test Street',
          lat: null,
          lng: null,
          dismissal_time: '15:00',
        },
      ],
      // The older Monday plan has an extra stop: the newest one is the one used.
      plans: [plan('2026-12-07', [stop, { ...stop, order_index: 2 }]), plan('2026-12-14')],
      vans: [
        {
          id: 'van',
          name: 'Van 1',
          kids_seats: 3,
          booster_seats: 0,
          is_walking: false,
          is_automatic: true,
        },
      ],
      cache: [leg('gym', 'riv', 10), leg('riv', 'gym', 10)],
      enrolled: [pupil('k1')],
    },
    rules
  );
  const school = (key: string) => result.schools.find((s) => s.key === key);

  it("seats a served school's child on the latest route for that weekday", () => {
    expect(result.routeDates).toEqual({ Mon: '2026-12-14' });
    expect(school('riv')).toMatchObject({ seatedCount: 1, reason: null });
    expect(result.fits.e1?.days[0]).toMatchObject({ day: 'Mon', problem: null });
  });

  it('says why the others are not seated', () => {
    expect(school('prospect:p1')?.reason).toBe('Waiting for 2 more children');
    expect(school('prospect:p2')?.reason).toBe("Unknown: the address isn't on the map yet");
    // A school with no place on the map has no drive times to look up yet.
    expect(result.missing.flat()).not.toContain('prospect:p2');
    expect(result.missing).toEqual([]);
    expect(result.unlocated).toEqual(['prospect:p2']);
  });
});

describe('planSchools with a free van', () => {
  const rows = (dateOfBirth: string | null) => ({
    entries: ['n1', 'n2', 'n3'].map((id) =>
      entry(id, { prospect_id: 'p1', date_of_birth: dateOfBirth })
    ),
    schools: [],
    prospects: [
      { id: 'p1', name: 'School p1', address: '2 Test Street', ...at.riv, dismissal_time: '15:00' },
    ],
    plans: [plan('2026-12-14', [])],
    vans: [
      {
        id: 'van',
        name: 'Van 1',
        kids_seats: 1,
        booster_seats: 0,
        is_walking: false,
        is_automatic: true,
      },
      {
        id: 'van2',
        name: 'Van 2',
        kids_seats: 6,
        booster_seats: 0,
        is_walking: false,
        is_automatic: true,
      },
    ],
    cache: [leg('gym', 'riv', 10), leg('riv', 'gym', 10)],
    enrolled: [pupil('k1')],
  });

  it('starts a new school on a van with no trip that day', () => {
    const result = planSchools(rows('2015-01-01'), rules);
    expect(result.schools[0]).toMatchObject({ seatedCount: 3, reason: null });
    expect(result.trips['idle:van2:Mon']).toBe('Van 2 (extra van)');
  });

  it('uses the free vans of a weekday whose plan has no trips at all', () => {
    const empty = { ...rows('2015-01-01'), plans: [{ plan_date: '2026-12-14', asp_routes: [] }] };
    expect(planSchools(empty, rules).schools[0]).toMatchObject({ seatedCount: 3, reason: null });
  });

  it('says a missing birth date, not "no room", when booster seats decide it', () => {
    const result = planSchools(rows(null), rules);
    expect(result.schools[0]?.reason).toBe(
      'Booster need unknown: add the birth date of 3 children'
    );
  });
});

describe('planSchools queue order', () => {
  // One seat left on the route: it goes to the older lead, or to a sibling family when asked.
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
  const holding = (id: string, more: object) => ({
    ...rows,
    entries: rows.entries.map((e) => (e.id === id ? { ...e, ...more } : e)),
  });

  it('seats the oldest lead first, or the priority family when siblings go first', () => {
    expect(seated(planSchools(rows, rules))).toEqual(['old']);
    const siblings = planSchools(rows, { ...rules, priority: new Set(['new']) });
    expect(seated(siblings)).toEqual(['new']);
    expect(siblings.places).toEqual({ new: 1, old: 2 });
  });

  it('gives a family moved up the seat, and still says where the rules would put it', () => {
    const result = planSchools(holding('new', { manual_position: 1 }), rules);
    expect(seated(result)).toEqual(['new']);
    expect(result.places).toEqual({ new: 1, old: 2 });
    expect(result.automatic).toEqual({ old: 1, new: 2 });
  });

  it('gives the seat to the next family when one is moved down', () => {
    const result = planSchools(holding('old', { manual_position: 2 }), rules);
    expect(seated(result)).toEqual(['new']);
    expect(result.places).toEqual({ new: 1, old: 2 });
  });

  it('keeps the seat of a family already offered a place', () => {
    const result = planSchools(
      holding('new', { status: 'offered', offered_on: '2026-12-10' }),
      rules
    );
    expect(seated(result)).toEqual(['new']);
    // Only waiting families have a place in line.
    expect(result.places).toEqual({ old: 1 });
  });

  it('measures the first family of a new school, before enough are waiting to start it', () => {
    const lead = entry('lead', { prospect_id: 'far' });
    const far = {
      id: 'far',
      name: 'School Far',
      address: '9 Test Street',
      lat: 49.3,
      lng: -123.3,
      dismissal_time: '15:00',
    };
    const result = planSchools({ ...rows, entries: [lead], prospects: [far] }, rules);
    expect(result.missing).toEqual(
      expect.arrayContaining([
        ['gym', 'prospect:far'],
        ['prospect:far', 'gym'],
      ])
    );
    expect(result.fits.lead?.days[0]?.problem).toEqual({ reason: 'unknown' });
  });
});
