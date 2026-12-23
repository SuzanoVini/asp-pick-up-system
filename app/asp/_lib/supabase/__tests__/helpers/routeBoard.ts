import type { PGlite } from '@electric-sql/pglite';
import { actAs, createTestDatabase, ENROLL_EVERYONE, ids, queryOne } from './testDatabase';

// Mondays, far enough ahead that the plan sync does not treat them as past.
export const WEEK_1 = '2099-01-05';
export const WEEK_2 = '2099-01-12';
export const WEEK_3 = '2099-01-19';
export const SMALL_CAR = '40000000-0000-4000-8000-000000000002';
export const OTHER_SCHOOL = '20000000-0000-4000-8000-000000000002';
export const HELPER = '50000000-0000-4000-8000-000000000002';

export const kid = (number: number) => `30000000-0000-4000-8000-00000000000${number}`;

type Statuses = Record<number, string>;
export const ALL: Statuses = { 1: 'P', 2: 'P', 3: 'P', 4: 'P' };

export function rows(statuses: Statuses, time = '15:00') {
  return JSON.stringify(
    Object.entries(statuses).map(([number, status]) => ({
      student_id: kid(Number(number)),
      status,
      dismissal_time: time,
      needs_booster: false,
      applied_rule_ids: [],
      is_manual: false,
      is_outside_program: false,
    }))
  );
}

/** Kids 1 and 2 at one school, 3 and 4 at another. A van for 4 kids, a car for 2, two staff. */
export async function seed() {
  const db = await createTestDatabase();
  await db.exec(`
    INSERT INTO auth.users(id) VALUES ('${ids.owner}');
    INSERT INTO user_profiles(id, full_name, role) VALUES ('${ids.owner}', 'Test User', 'owner');
    INSERT INTO asp_schools(id, name, standard_dismissal_time) VALUES
      ('${ids.school}', 'School One', '15:00'), ('${OTHER_SCHOOL}', 'School Two', '15:00');
    INSERT INTO asp_students(id, name, school_id) VALUES
      ('${kid(1)}', 'Kid 1', '${ids.school}'), ('${kid(2)}', 'Kid 2', '${ids.school}'),
      ('${kid(3)}', 'Kid 3', '${OTHER_SCHOOL}'), ('${kid(4)}', 'Kid 4', '${OTHER_SCHOOL}');
    INSERT INTO asp_vehicles(id, name, total_seats, kids_seats, sort_order) VALUES
      ('${ids.vehicle}', 'Van', 6, 4, 1), ('${SMALL_CAR}', 'Car', 4, 2, 2);
    INSERT INTO asp_staff(id, name, capabilities) VALUES
      ('${ids.driver}', 'Driver One', '{driver}'), ('${HELPER}', 'Helper One', '{helper}');
    ${ENROLL_EVERYONE}
  `);
  await actAs(db, ids.owner);
  return db;
}

export async function createPlan(db: PGlite, date: string, statuses: Statuses = ALL, copy = true) {
  await db.query('SELECT public.asp_create_plan($1, $2, $3)', [date, rows(statuses), copy]);
}

export async function save(db: PGlite, date: string, statuses: Statuses, time?: string) {
  await db.query('SELECT public.asp_save_attendance($1, $2)', [date, rows(statuses, time)]);
}

/** A vehicle's nth trip on a date. */
export async function trip(db: PGlite, date: string, vehicle = ids.vehicle, number = 1) {
  const sql = `SELECT id FROM asp_routes WHERE date = '${date}' AND vehicle_id = '${vehicle}'
    ORDER BY run_number OFFSET ${number - 1} LIMIT 1`;
  return (await queryOne<{ id: string }>(db, sql)).id;
}

export async function seat(
  db: PGlite,
  route: string,
  number: number,
  seatNumber: number | null = null
) {
  await db.query('SELECT public.asp_assign_route_student($1, $2, NULL, $3)', [
    route,
    kid(number),
    seatNumber,
  ]);
}

export async function stopId(db: PGlite, date: string, number: number) {
  const sql = `SELECT stop.id FROM asp_route_stops stop JOIN asp_routes route ON route.id = route_id
    WHERE date = '${date}' AND student_id = '${kid(number)}'`;
  return (await queryOne<{ id: string }>(db, sql)).id;
}

export async function list(db: PGlite, sql: string) {
  return (await db.query<{ text: string }>(sql)).rows.map((row) => row.text);
}

/** Like "Van 1: Kid 1". */
export function seats(db: PGlite, date: string) {
  return list(
    db,
    `SELECT vehicle_name_snapshot || ' ' || seat_number || ': ' || student_name_snapshot AS text
     FROM asp_route_stops stop JOIN asp_routes route ON route.id = route_id
     WHERE date = '${date}' ORDER BY run_number, seat_number`
  );
}

export function trips(db: PGlite, date: string) {
  return list(
    db,
    `SELECT concat_ws(', ', COALESCE(vehicle_name_snapshot, 'none'), trip_label,
       driver_name_snapshot, helper_name_snapshot) AS text
     FROM asp_routes WHERE date = '${date}' ORDER BY run_number`
  );
}

export function changes(db: PGlite, date: string) {
  return list(
    db,
    `SELECT kind || ': ' || subject_name || ', ' || detail AS text
     FROM asp_plan_changes change JOIN asp_route_plans plan ON plan.id = plan_id
     WHERE plan_date = '${date}' ORDER BY 1`
  );
}

export async function addTrip(db: PGlite, date: string, vehicle: string) {
  const sql = `SELECT (public.asp_create_route_lane(id)).id FROM asp_route_plans WHERE plan_date = '${date}'`;
  const { id } = await queryOne<{ id: string }>(db, sql);
  await db.query('SELECT public.asp_set_route_vehicle($1, $2)', [id, vehicle]);
  return id;
}

export async function setStaff(db: PGlite, route: string, role: string, staff: string | null) {
  await db.query('SELECT public.asp_set_trip_staff($1, $2, $3)', [route, role, staff]);
}
