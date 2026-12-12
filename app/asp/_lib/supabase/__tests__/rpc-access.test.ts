import {
  createTestDatabase,
  date,
  expectSqlFailure,
  ids,
  queryOne,
  seedThreeStudentRoute,
} from './helpers/testDatabase';

jest.setTimeout(30_000);

describe('route management migrations in PostgreSQL', () => {
  it('supports the guarded owner workflow from a clean database', async () => {
    const db = await createTestDatabase();

    await db.exec(`
			INSERT INTO auth.users(id, email) VALUES
				('${ids.owner}', 'owner@example.test'),
				('${ids.staffUser}', 'staff@example.test');
			INSERT INTO user_profiles(id, full_name, role) VALUES
				('${ids.owner}', 'owner@example.test', 'owner'),
				('${ids.staffUser}', 'staff@example.test', 'staff');
			INSERT INTO asp_schools(id, name, address) VALUES
				('${ids.school}', 'School One', '1 School Street');
			INSERT INTO asp_students(id, name, school_id, date_of_birth) VALUES
				('${ids.student}', 'Student One', '${ids.school}', '2020-01-01');
			INSERT INTO asp_vehicles(id, name, total_seats, kids_seats, booster_seats, license_plate)
			VALUES ('${ids.vehicle}', 'Van One', 8, 6, 2, 'TEST-123');
			INSERT INTO asp_staff(id, name, capabilities) VALUES
				('${ids.driver}', 'Driver One', ARRAY['driver']);
			INSERT INTO asp_staff_availability(staff_id, date, is_available) VALUES
				('${ids.driver}', '${date}', true);
			SELECT set_config('request.jwt.claim.sub', '${ids.owner}', false);
			SET ROLE authenticated;
		`);

    await db.exec(`
			SELECT public.asp_replace_route_plan_snapshot(
				'${date}',
				jsonb_build_array(jsonb_build_object(
					'student_id', '${ids.student}', 'school_id', '${ids.school}',
					'attendance_status', 'P', 'drop_off_only', false, 'needs_booster', true,
					'student_name_snapshot', 'Student One', 'school_name_snapshot', 'School One'
				))
			);
			SELECT public.asp_create_route_lane((SELECT id FROM asp_route_plans WHERE plan_date = '${date}'));
			SELECT public.asp_set_route_vehicle((SELECT id FROM asp_routes WHERE date = '${date}'), '${ids.vehicle}');
			SELECT public.asp_upsert_staff_assignment_for_vehicle_date('${ids.driver}', '${date}', '${ids.vehicle}', 'driver');
			SELECT public.asp_assign_route_student((SELECT id FROM asp_routes WHERE date = '${date}'), '${ids.student}', NULL);
			SELECT public.asp_finalize_route_plan(
				(SELECT id FROM asp_route_plans WHERE plan_date = '${date}'),
				ARRAY[]::text[], ARRAY[]::text[], NULL
			);
		`);

    const finalized = await db.query<{
      plan_status: string;
      driver_name_snapshot: string;
      plate_number_snapshot: string;
    }>(`
			SELECT plan.status AS plan_status, route.driver_name_snapshot, route.plate_number_snapshot
			FROM asp_route_plans plan JOIN asp_routes route ON route.plan_id = plan.id
			WHERE plan.plan_date = '${date}'
		`);
    expect(finalized.rows).toEqual([
      expect.objectContaining({
        plan_status: 'finalized',
        driver_name_snapshot: 'Driver One',
        plate_number_snapshot: 'TEST-123',
      }),
    ]);
    await expectSqlFailure(
      db,
      `SELECT public.asp_assign_route_student((SELECT id FROM asp_routes WHERE date = '${date}'), '${ids.student}', NULL);`,
      'not editable'
    );

    await db.exec(`
			SELECT public.asp_reopen_route_plan(
				(SELECT id FROM asp_route_plans WHERE plan_date = '${date}'), 'Owner correction'
			);
			UPDATE asp_routes SET status = 'completed' WHERE date = '${date}';
		`);
    await expectSqlFailure(
      db,
      'SELECT public.asp_remove_route_stop((SELECT id FROM asp_route_stops LIMIT 1));',
      'not editable'
    );

    await db.exec('RESET ROLE');
    const audit = await queryOne<{ count: number }>(
      db,
      'SELECT COUNT(*)::integer AS count FROM asp_audit_events'
    );
    expect(audit.count).toBeGreaterThanOrEqual(7);
    await db.close();
  });

  it('rejects an authenticated user with no profile row from owner-only and staff RPCs', async () => {
    const { db, planId } = await seedThreeStudentRoute();
    const noProfile = '10000000-0000-4000-8000-000000000099';
    await db.exec(`
			RESET ROLE;
			INSERT INTO auth.users(id, email) VALUES ('${noProfile}', 'noprofile@example.test');
			SELECT set_config('request.jwt.claim.sub', '${noProfile}', false);
			SET ROLE authenticated;
		`);

    await expectSqlFailure(
      db,
      `SELECT public.asp_create_route_lane('${planId}');`,
      'Not authorized'
    );
    await expectSqlFailure(
      db,
      `SELECT public.asp_persist_materialized_attendance_and_sync_plan('${date}', jsonb_build_array(
				jsonb_build_object('student_id', '${ids.student}', 'status', 'A', 'modified_by', 'system')
			));`,
      'Not authorized'
    );
    await expectSqlFailure(
      db,
      `SELECT public.asp_save_attendance_override_and_sync_plan('${ids.student}', '${date}', 'A', NULL);`,
      'Not authorized'
    );

    await db.exec('RESET ROLE');
    const lanes = await queryOne<{ count: number }>(
      db,
      `SELECT COUNT(*)::integer AS count FROM asp_routes WHERE date = '${date}'`
    );
    expect(lanes.count).toBe(1);
    await db.close();
  });
});
