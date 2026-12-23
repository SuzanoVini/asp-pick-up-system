import type { PGlite } from '@electric-sql/pglite';
import {
  actAs,
  createTestDatabase,
  ENROLL_EVERYONE,
  ids,
  queryOne,
  studentTwo,
} from './helpers/testDatabase';

jest.setTimeout(30_000);

const date = '2099-01-05';

async function save(db: PGlite, rows: Record<string, unknown>[], onDate = date) {
  await db.query('SELECT public.asp_save_attendance($1, $2)', [onDate, JSON.stringify(rows)]);
}

function present(studentId: string, time: string, status = 'P') {
  return {
    student_id: studentId,
    status,
    dismissal_time: time,
    needs_booster: false,
    applied_rule_ids: [],
    is_manual: false,
    is_outside_program: false,
  };
}

/** Sets a status by hand (null for automatic), with the day as the app recalculates it. */
async function change(
  db: PGlite,
  status: string | null,
  rows: Record<string, unknown>[],
  time: string | null = null
) {
  await db.query('SELECT public.asp_change_attendance($1, $2, $3, $5, $4)', [
    ids.student,
    date,
    status,
    JSON.stringify(rows.map((row) => ({ ...row, is_manual: status !== null, manual_time: time }))),
    time,
  ]);
}

/** What is saved for the first child: attendance, plan and seat. */
async function savedFor(db: PGlite) {
  const sql = `
    SELECT attendance.is_manual_override AS manual, attendance.resolved_status AS status,
      plan_student.attendance_status AS planned, stop.dismissal_time_snapshot::text AS seat_time
    FROM asp_daily_attendance attendance
    LEFT JOIN asp_route_plan_students plan_student USING (student_id)
    LEFT JOIN asp_route_stops stop USING (student_id)
    WHERE student_id = '${ids.student}'`;
  return queryOne(db, sql);
}

/** Two children on a plan for the date, with one trip and nobody seated. */
async function seedPlan() {
  const db = await createTestDatabase();
  await db.exec(`
    INSERT INTO auth.users(id) VALUES ('${ids.owner}');
    INSERT INTO user_profiles(id, full_name, role) VALUES ('${ids.owner}', 'Test User', 'owner');
    INSERT INTO asp_schools(id, name, standard_dismissal_time)
      VALUES ('${ids.school}', 'School One', '15:00');
    INSERT INTO asp_students(id, name, school_id) VALUES
      ('${ids.student}', 'Student One', '${ids.school}'),
      ('${studentTwo}', 'Student Two', '${ids.school}');
    INSERT INTO asp_vehicles(id, name, total_seats, kids_seats)
      VALUES ('${ids.vehicle}', 'Van One', 8, 6);
    ${ENROLL_EVERYONE}
  `);
  await actAs(db, ids.owner);
  await db.exec(`
    SELECT public.asp_replace_route_plan_snapshot('${date}', '[]');
    SELECT public.asp_create_route_lane((SELECT id FROM asp_route_plans));
    SELECT public.asp_set_route_vehicle((SELECT id FROM asp_routes), '${ids.vehicle}');
  `);
  await save(db, [present(ids.student, '14:00', 'ED'), present(studentTwo, '15:20')]);
  return db;
}

async function seat(db: PGlite, studentId: string) {
  const sql = `SELECT public.asp_assign_route_student((SELECT id FROM asp_routes), '${studentId}', NULL)`;
  await db.query(sql);
}

async function seatedTimes(db: PGlite) {
  const { rows } = await db.query<{ name: string; time: string }>(`
    SELECT student_name_snapshot AS name, dismissal_time_snapshot::text AS time
    FROM asp_route_stops ORDER BY seat_number`);
  return rows.map((row) => `${row.name} ${row.time}`);
}

describe('attendance and the route plan', () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await seedPlan();
  });
  afterEach(() => db.close());

  it("seats children at the day's time, not the school's normal time", async () => {
    await seat(db, ids.student);
    await seat(db, studentTwo);
    expect(await seatedTimes(db)).toEqual(['Student One 14:00:00', 'Student Two 15:20:00']);
  });

  it('updates a seated child when the time changes', async () => {
    await seat(db, ids.student);
    await save(db, [present(ids.student, '13:30', 'ED')]);
    expect(await seatedTimes(db)).toEqual(['Student One 13:30:00']);
  });

  it('unseats a child who becomes absent or drop-off only', async () => {
    await seat(db, ids.student);
    await seat(db, studentTwo);
    await save(db, [present(ids.student, '15:00', 'D'), present(studentTwo, '15:00', 'A')]);
    expect(await seatedTimes(db)).toEqual([]);
  });

  it('unseats a child who leaves the program', async () => {
    await seat(db, ids.student);
    await db.exec(
      `RESET ROLE; UPDATE asp_enrollments SET end_date = asp_today() - 1 WHERE student_id = '${ids.student}'`
    );
    await save(db, [present(studentTwo, '15:00')]);
    expect(await seatedTimes(db)).toEqual([]);
  });

  const absent = { ...present(ids.student, '', 'A'), dismissal_time: null };

  it('keeps a manual absence when the day is recalculated', async () => {
    await seat(db, ids.student);
    await change(db, 'A', [absent]);
    await save(db, [{ ...absent, is_manual: true }, present(studentTwo, '15:00')]);
    const saved = { manual: true, status: 'A', planned: 'A', seat_time: null };
    expect(await savedFor(db)).toEqual(saved);
  });

  it('moves attendance, plan and seat together, there and back', async () => {
    await seat(db, ids.student);
    await change(db, 'ED', [present(ids.student, '13:15', 'ED')]);
    const early = { manual: true, status: 'ED', planned: 'ED', seat_time: '13:15:00' };
    expect(await savedFor(db)).toEqual(early);

    await change(db, null, [present(ids.student, '15:00')]);
    const normal = { manual: false, status: 'P', planned: 'P', seat_time: '15:00:00' };
    expect(await savedFor(db)).toEqual(normal);
  });

  it('changes nothing when the recalculated day cannot be saved', async () => {
    await seat(db, ids.student);
    const before = await savedFor(db);
    await expect(change(db, 'P', [present(ids.student, 'noon')])).rejects.toThrow('time');
    expect(await savedFor(db)).toEqual(before);
  });

  it('plans the calculated status when the day overrules what was set by hand', async () => {
    // An extra pick-up set by hand, then a closure that day: the app calculates N.
    await change(db, 'E', [present(ids.student, '15:00', 'E')]);
    const cancelled = { ...absent, status: 'N', is_manual: true, manual_status: 'E' };
    await save(db, [cancelled]);
    expect(await savedFor(db)).toMatchObject({ manual: true, status: 'N', planned: 'N' });
    // A calculation made before the extra was set by hand is still skipped.
    await save(db, [{ ...cancelled, manual_status: 'P' }]);
    expect(await savedFor(db)).toMatchObject({ status: 'N' });
  });

  it('ignores a calculation made before a status was set by hand', async () => {
    await change(db, 'A', [absent]);
    await save(db, [present(ids.student, '15:00')]);
    expect(await savedFor(db)).toMatchObject({ manual: true, status: 'A', planned: 'A' });
  });

  it('ignores a calculation made before the time was changed by hand', async () => {
    await seat(db, ids.student);
    await change(db, 'P', [present(ids.student, '16:00')], '16:00');
    await save(db, [{ ...present(ids.student, '15:30'), is_manual: true, manual_time: '15:30' }]);
    expect(await savedFor(db)).toMatchObject({ seat_time: '16:00:00' });

    await change(db, 'P', [present(ids.student, '15:00')], null);
    await save(db, [{ ...present(ids.student, '16:00'), is_manual: true, manual_time: '16:00' }]);
    expect(await savedFor(db)).toMatchObject({ seat_time: '15:00:00' });
  });

  it('ignores a calculation made before a status went back to automatic', async () => {
    await change(db, 'A', [absent]);
    await change(db, null, [present(ids.student, '15:00')]);
    await save(db, [{ ...absent, is_manual: true }]);
    expect(await savedFor(db)).toMatchObject({ manual: false, status: 'P', planned: 'P' });
  });

  // Before the first pickup day the calculation says N, whatever was set by hand.
  it('does not let a manual status seat a child outside the program', async () => {
    await change(db, 'P', [{ ...absent, status: 'N', is_outside_program: true }]);
    expect(await savedFor(db)).toMatchObject({ manual: true, status: 'N', planned: 'N' });
    await expect(seat(db, ids.student)).rejects.toThrow('not routable');
  });

  it.each(['X', '', 'p'])('rejects the invalid status "%s"', async (status) => {
    await expect(change(db, status, [])).rejects.toThrow('Invalid attendance status');
    await expect(save(db, [present(ids.student, '15:00', status)])).rejects.toThrow('check');
  });

  it('ignores a time zone that does not exist', async () => {
    await db.query('SELECT public.asp_save_settings(\'{"timezone": "Mars/Olympus"}\')');
    await seat(db, ids.student);
    await save(db, [present(ids.student, '13:30', 'ED')]);
    expect(await seatedTimes(db)).toEqual(['Student One 13:30:00']);
  });

  it("leaves a past day's plan alone", async () => {
    await seat(db, ids.student);
    await db.exec("UPDATE asp_route_plans SET plan_date = '2020-01-06'");
    await save(db, [present(ids.student, '15:00', 'A')], '2020-01-06');
    expect(await seatedTimes(db)).toEqual(['Student One 14:00:00']);
  });

  it('still accepts the calls the previous version of the app makes', async () => {
    await db.query('SELECT public.asp_persist_materialized_attendance_and_sync_plan($1, $2)', [
      '2099-01-06',
      JSON.stringify([{ student_id: ids.student, status: 'P', is_manual_override: false }]),
    ]);
    const row = await queryOne(
      db,
      "SELECT status FROM asp_daily_attendance WHERE date = '2099-01-06'"
    );
    expect(row).toEqual({ status: 'P' });
  });
});

describe('drop-off days', () => {
  it('drops a day that leaves the contract', async () => {
    const db = await seedPlan();
    await db.exec(`
      UPDATE asp_enrollments SET contract_days = '{Mon,Tue,Wed}', drop_off_days = '{Mon,Wed,Fri}';
      UPDATE asp_enrollments SET contract_days = '{Tue,Wed}';
    `);
    const row = await queryOne(
      db,
      'SELECT contract_days, drop_off_days FROM asp_enrollments LIMIT 1'
    );
    expect(row).toEqual({ contract_days: ['Tue', 'Wed'], drop_off_days: ['Wed'] });
    await db.close();
  });
});
