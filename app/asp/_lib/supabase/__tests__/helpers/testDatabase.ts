import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';

export const ids = {
  owner: '10000000-0000-4000-8000-000000000001',
  staffUser: '10000000-0000-4000-8000-000000000002',
  school: '20000000-0000-4000-8000-000000000001',
  student: '30000000-0000-4000-8000-000000000001',
  vehicle: '40000000-0000-4000-8000-000000000001',
  driver: '50000000-0000-4000-8000-000000000001',
};
export const date = '2026-07-06';
export const studentTwo = '30000000-0000-4000-8000-000000000002';
export const studentThree = '30000000-0000-4000-8000-000000000003';

export async function expectSqlFailure(db: PGlite, sql: string, message: string) {
  await expect(db.exec(sql)).rejects.toThrow(message);
}

/** The only row a query returns. Fails the test when there is none. */
export async function queryOne<T>(db: PGlite, sql: string): Promise<T> {
  const [row] = (await db.query<T>(sql)).rows;
  if (!row) {
    throw new Error(`No rows for: ${sql}`);
  }
  return row;
}

async function queryId(db: PGlite, sql: string): Promise<string> {
  return (await queryOne<{ id: string }>(db, sql)).id;
}

const MIGRATIONS = join(process.cwd(), 'supabase', 'migrations');
const extensions = { btree_gist };

export async function applyMigrations(db: PGlite, wanted: (name: string) => boolean) {
  const names = readdirSync(MIGRATIONS).filter((name) => name.endsWith('.sql') && wanted(name));
  for (const name of names.sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, name), 'utf8'));
  }
}

/** An in-memory Postgres with the Supabase roles and none of the migrations. */
export async function createEmptyDatabase(): Promise<PGlite> {
  const db = new PGlite({ extensions });
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    -- Supabase grants these by default, so a migration has to revoke what it wants private.
    GRANT USAGE ON SCHEMA public, auth TO anon, authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated;
  `);
  return db;
}

/** One school year that covers every date a test uses. */
export const ONE_LONG_YEAR = `
  DELETE FROM asp_school_years;
  INSERT INTO asp_school_years(starts_on, ends_on) VALUES ('2020-01-01', '2099-12-31');`;

/** Everyone in the list, enrolled for the whole year, Monday to Friday. */
export const ENROLL_EVERYONE = `
  INSERT INTO asp_enrollments(student_id, start_date, contract_days, status)
  SELECT id, '2020-01-01', '{Mon,Tue,Wed,Thu,Fri}', 'active' FROM asp_students;`;

let migrated: Promise<Blob> | undefined;
async function migratedDump() {
  const db = await createEmptyDatabase();
  await applyMigrations(db, () => true);
  await db.exec(ONE_LONG_YEAR);
  const dump = await db.dumpDataDir('none');
  await db.close();
  return dump;
}

/** A fresh database with every migration applied. They run once per test file, then are copied. */
export async function createTestDatabase(): Promise<PGlite> {
  migrated ??= migratedDump();
  return new PGlite({ extensions, loadDataDir: await migrated });
}

/** Runs what follows as this user, or signed out when null. */
export async function actAs(db: PGlite, userId: string | null) {
  await db.exec(`
    RESET ROLE;
    SELECT set_config('request.jwt.claim.sub', '${userId ?? ''}', false);
    SET ROLE ${userId ? 'authenticated' : 'anon'};
  `);
}

// Bootstraps a fresh PGlite database, runs all migrations, seeds an owner/school/vehicle,
// and routes 3 base students (seats 1, 2, 3 in that order). Any extraStudents are added to
// the plan snapshot but left unrouted. asp_replace_route_plan_snapshot refuses to run again once
// a route lane exists, so every student a test needs — routed or not — must be listed here.
export async function seedThreeStudentRoute(
  extraStudents: Array<{ id: string; name: string }> = []
) {
  const db = await createTestDatabase();
  await db.exec(`
		INSERT INTO auth.users(id, email) VALUES ('${ids.owner}', 'owner@example.test');
		INSERT INTO user_profiles(id, full_name, role) VALUES ('${ids.owner}', 'owner@example.test', 'owner');
		INSERT INTO asp_schools(id, name, address) VALUES ('${ids.school}', 'School One', '1 School Street');
		INSERT INTO asp_students(id, name, school_id, date_of_birth) VALUES
			('${ids.student}', 'Student One', '${ids.school}', '2020-01-01'),
			('${studentTwo}', 'Student Two', '${ids.school}', '2020-01-01'),
			('${studentThree}', 'Student Three', '${ids.school}', '2020-01-01')
			${extraStudents.map((student) => `, ('${student.id}', '${student.name}', '${ids.school}', '2020-01-01')`).join('')};
		INSERT INTO asp_vehicles(id, name, total_seats, kids_seats, booster_seats, license_plate)
		VALUES ('${ids.vehicle}', 'Van One', 8, 6, 2, 'TEST-124');
		SELECT set_config('request.jwt.claim.sub', '${ids.owner}', false);
		SET ROLE authenticated;
	`);

  const snapshotStudents = [
    { id: ids.student, name: 'Student One' },
    { id: studentTwo, name: 'Student Two' },
    { id: studentThree, name: 'Student Three' },
    ...extraStudents,
  ]
    .map(
      (student) =>
        `jsonb_build_object('student_id', '${student.id}', 'school_id', '${ids.school}', 'attendance_status', 'P', 'drop_off_only', false, 'needs_booster', false, 'student_name_snapshot', '${student.name}', 'school_name_snapshot', 'School One')`
    )
    .join(',\n\t\t\t');
  await db.exec(`
		SELECT public.asp_replace_route_plan_snapshot('${date}', jsonb_build_array(
			${snapshotStudents}
		));
		SELECT public.asp_create_route_lane((SELECT id FROM asp_route_plans WHERE plan_date = '${date}'));
		SELECT public.asp_set_route_vehicle((SELECT id FROM asp_routes WHERE date = '${date}'), '${ids.vehicle}');
		SELECT public.asp_assign_route_student((SELECT id FROM asp_routes WHERE date = '${date}'), '${ids.student}', NULL);
		SELECT public.asp_assign_route_student((SELECT id FROM asp_routes WHERE date = '${date}'), '${studentTwo}', NULL);
		SELECT public.asp_assign_route_student((SELECT id FROM asp_routes WHERE date = '${date}'), '${studentThree}', NULL);
	`);

  const routeId = await queryId(db, `SELECT id FROM asp_routes WHERE date = '${date}'`);
  const planId = await queryId(db, `SELECT id FROM asp_route_plans WHERE plan_date = '${date}'`);
  const stopIds = (
    await db.query<{ id: string }>(`
			SELECT id FROM asp_route_stops WHERE route_id = '${routeId}' ORDER BY seat_number
		`)
  ).rows.map((row) => row.id);

  return { db, planId, routeId, stopIds };
}
