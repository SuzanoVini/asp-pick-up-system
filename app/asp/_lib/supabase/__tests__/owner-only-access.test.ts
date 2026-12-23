import type { PGlite } from '@electric-sql/pglite';
import { actAs, ids, queryOne, seedThreeStudentRoute } from './helpers/testDatabase';

jest.setTimeout(30_000);

const noProfile = '10000000-0000-4000-8000-000000000099';

// Found in the catalog, so a table or function added later is covered too.
const RELATIONS = `
  SELECT relname AS name FROM pg_class
  WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'v', 'm')
    AND relname LIKE 'asp\\_%' ORDER BY relname`;

// is_owner() only reveals the caller's own role. Triggers cannot be called directly.
const CALLS = `
  SELECT format('SELECT public.%I(%s)', p.proname,
    (SELECT string_agg('NULL::' || format_type(t, NULL), ', ') FROM unnest(p.proargtypes) t)) AS sql
  FROM pg_proc p
  WHERE p.pronamespace = 'public'::regnamespace AND p.prorettype <> 'trigger'::regtype
    AND p.proname <> 'is_owner'
    AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')`;

async function list(db: PGlite, sql: string): Promise<string[]> {
  const { rows } = await db.query<Record<string, string>>(sql);
  return rows.map((row) => Object.values(row)[0] ?? '');
}

async function countRows(db: PGlite, relation: string): Promise<number> {
  try {
    const sql = `SELECT COUNT(*)::integer AS count FROM public.${relation}`;
    return (await queryOne<{ count: number }>(db, sql)).count;
  } catch (error) {
    if (String(error).includes('permission denied')) {
      return 0;
    }
    throw error;
  }
}

/** Puts at least one row in every asp_ table, bypassing constraints. */
async function fillEveryTable(db: PGlite) {
  await db.exec(`
    RESET ROLE;
    INSERT INTO auth.users(id) VALUES ('${ids.staffUser}'), ('${noProfile}');
    INSERT INTO user_profiles(id, full_name, role) VALUES ('${ids.staffUser}', 'Test User', 'staff');
    INSERT INTO asp_guardians(student_id, name) VALUES ('${ids.student}', 'Guardian One');
    INSERT INTO asp_enrollments(student_id, start_date, contract_days)
      VALUES ('${ids.student}', '2026-01-01', ARRAY['Mon']);
    INSERT INTO asp_daily_attendance(student_id, date, status)
      VALUES ('${ids.student}', '2026-07-06', 'P');
    INSERT INTO asp_staff(id, name, capabilities)
      VALUES ('${ids.driver}', 'Driver One', ARRAY['driver']);
    INSERT INTO asp_staff_availability(staff_id, date) VALUES ('${ids.driver}', '2026-07-06');
    INSERT INTO asp_staff_assignments(staff_id, date, vehicle_id, role)
      VALUES ('${ids.driver}', '2026-07-06', '${ids.vehicle}', 'driver');
    INSERT INTO asp_waitlist(child_name) VALUES ('Child One');
    INSERT INTO asp_school_prospects(name, address, dismissal_time)
      VALUES ('School Three', '3 Test Street', '15:00');
    INSERT INTO asp_calendar_rules(rule_type, target_type, start_date, end_date)
      VALUES ('District-Wide Break', 'all', '2026-01-01', '2026-01-02');
    INSERT INTO asp_plan_changes(plan_id, kind, subject_id, subject_name, detail)
      SELECT id, 'removed', '${ids.student}', 'Student One', 'Absent' FROM asp_route_plans;
    INSERT INTO asp_route_exports(route_id, version, fingerprint, filename, document)
      SELECT id, 1, 'x', 'x.pdf', '{}' FROM asp_routes;
    INSERT INTO asp_sync_events(event_type, source_system) VALUES ('test', 'test');
    INSERT INTO asp_gym_exits(cancellation_id, student_id, enrollment_id, last_day, state)
      SELECT gen_random_uuid(), student_id, id, '2026-07-06', 'ended' FROM asp_enrollments;
    INSERT INTO asp_gym_signups(enrollment_id, student_id, signup_id, made_on)
      SELECT id, student_id, gen_random_uuid(), '2026-07-06' FROM asp_enrollments
      ON CONFLICT DO NOTHING;
    INSERT INTO asp_gym_ends(enrollment_id) SELECT id FROM asp_enrollments;
    INSERT INTO asp_school_year_schools(school_year_id, school_id)
      SELECT id, '${ids.school}' FROM asp_school_years ON CONFLICT DO NOTHING;
    INSERT INTO asp_map_calls(day, service, calls) VALUES ('2026-01-01', 'routes', 1);
    INSERT INTO asp_distance_cache(provider, origin_lat_lng, destination_lat_lng, distance_km, duration_min)
      VALUES ('test', '0,0', '1,1', 1, 1);
  `);
}

describe('owner-only access', () => {
  let db: PGlite;
  let relations: string[];
  let calls: string[];

  beforeAll(async () => {
    ({ db } = await seedThreeStudentRoute());
    await fillEveryTable(db);
    relations = await list(db, RELATIONS);
    calls = await list(db, CALLS);
  });

  afterAll(() => db.close());

  it('has data in every table, so the checks below mean something', async () => {
    await db.exec('RESET ROLE');
    for (const relation of relations) {
      expect([relation, await countRows(db, relation)]).not.toEqual([relation, 0]);
    }
    expect(calls.length).toBeGreaterThan(10);
  });

  // Inside the gym app, staff can read the gym's own tables. None of them may lead to pick-up data.
  it('adds nothing to tables outside the pick-up section', async () => {
    await db.exec('RESET ROLE');
    const links = await list(
      db,
      `SELECT conrelid::regclass::text FROM pg_constraint
       WHERE contype = 'f' AND confrelid::regclass::text LIKE 'asp\\_%'
         AND conrelid::regclass::text NOT LIKE 'asp\\_%'`
    );
    expect(links).toEqual([]);
  });

  it('lets the owner read', async () => {
    await actAs(db, ids.owner);
    expect(await countRows(db, 'asp_students')).toBe(3);
  });

  describe.each([
    ['staff', ids.staffUser],
    ['a user without a profile', noProfile],
    ['a signed-out visitor', null],
  ])('%s', (_label, userId) => {
    beforeEach(() => actAs(db, userId));

    it('reads nothing', async () => {
      const visible: string[] = [];
      for (const relation of relations) {
        if ((await countRows(db, relation)) > 0) {
          visible.push(relation);
        }
      }
      expect(visible).toEqual([]);
    });

    it('cannot call any function', async () => {
      const allowed: string[] = [];
      for (const sql of calls) {
        const error = await db.query(sql).then(
          () => '',
          (cause) => String(cause)
        );
        if (!/Not authorized|permission denied/.test(error)) {
          allowed.push(`${sql}: ${error}`);
        }
      }
      expect(allowed).toEqual([]);
    });

    it('cannot write', async () => {
      const insert = db.query("INSERT INTO asp_schools(name) VALUES ('Intruder School')");
      await expect(insert).rejects.toThrow(/row-level security|permission denied/);
    });
  });
});
