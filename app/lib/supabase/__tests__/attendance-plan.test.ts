import type { PGlite } from '@electric-sql/pglite';
import { actAs, createTestDatabase, ids, queryOne, studentTwo } from './helpers/testDatabase';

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
  };
}

async function override(db: PGlite, status: string, time: string | null = null) {
  await db.query('SELECT public.save_attendance_override_and_sync_plan($1, $2, $3, $4)', [
    ids.student,
    date,
    status,
    time,
  ]);
}

/** Two children on a plan for the date, with one trip and nobody seated. */
async function seedPlan() {
  const db = await createTestDatabase();
  await db.exec(`
    INSERT INTO auth.users(id) VALUES ('${ids.owner}');
    INSERT INTO user_profiles(id, role) VALUES ('${ids.owner}', 'owner');
    INSERT INTO asp_schools(id, name, standard_dismissal_time)
      VALUES ('${ids.school}', 'School One', '15:00');
    INSERT INTO asp_students(id, name, school_id) VALUES
      ('${ids.student}', 'Student One', '${ids.school}'),
      ('${studentTwo}', 'Student Two', '${ids.school}');
    INSERT INTO asp_vehicles(id, name, total_seats, kids_seats)
      VALUES ('${ids.vehicle}', 'Van One', 8, 6);
  `);
  await actAs(db, ids.owner);
  await db.exec(`
    SELECT public.replace_route_plan_snapshot('${date}', '[]');
    SELECT public.create_route_lane((SELECT id FROM asp_route_plans));
    SELECT public.set_route_vehicle((SELECT id FROM asp_routes), '${ids.vehicle}');
  `);
  await save(db, [present(ids.student, '14:00', 'ED'), present(studentTwo, '15:20')]);
  return db;
}

async function seat(db: PGlite, studentId: string) {
  const sql = `SELECT public.assign_route_student((SELECT id FROM asp_routes), '${studentId}', NULL)`;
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
    await db.exec(`UPDATE asp_students SET status = 'former' WHERE id = '${ids.student}'`);
    await save(db, [present(studentTwo, '15:00')]);
    expect(await seatedTimes(db)).toEqual([]);
  });

  it('keeps a status set by hand when the day is recalculated', async () => {
    await override(db, 'A');
    await save(db, [present(studentTwo, '15:00')]);
    const row = await queryOne(
      db,
      `SELECT status, is_manual_override FROM asp_daily_attendance WHERE student_id = '${ids.student}'`
    );
    expect(row).toEqual({ status: 'A', is_manual_override: true });
  });

  it('returns to the calculated status once the override is cleared', async () => {
    await override(db, 'A');
    await db.query('SELECT public.asp_clear_attendance_override($1, $2)', [ids.student, date]);
    await save(db, [present(ids.student, '14:00', 'ED')]);
    const row = await queryOne(
      db,
      `SELECT status, is_manual_override FROM asp_daily_attendance WHERE student_id = '${ids.student}'`
    );
    expect(row).toEqual({ status: 'ED', is_manual_override: false });
  });

  // Before the first pickup day the calculation says N, whatever was set by hand.
  it('does not let an override seat a child outside the program', async () => {
    await override(db, 'P');
    await save(db, [{ ...present(ids.student, '15:00', 'N'), dismissal_time: null }]);
    await expect(seat(db, ids.student)).rejects.toThrow('not routable');
  });

  it.each(['X', '', 'p'])('rejects the invalid status "%s"', async (status) => {
    await expect(override(db, status)).rejects.toThrow('Invalid attendance status');
    await expect(save(db, [present(ids.student, '15:00', status)])).rejects.toThrow('check');
  });

  it("leaves a past day's plan alone", async () => {
    await seat(db, ids.student);
    await db.exec("UPDATE asp_route_plans SET plan_date = '2020-01-06'");
    await save(db, [present(ids.student, '15:00', 'A')], '2020-01-06');
    expect(await seatedTimes(db)).toEqual(['Student One 14:00:00']);
  });

  it('still accepts the calls the previous version of the app makes', async () => {
    await db.query('SELECT public.persist_materialized_attendance_and_sync_plan($1, $2)', [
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
      INSERT INTO asp_enrollments(student_id, start_date, contract_days, drop_off_days)
        VALUES ('${ids.student}', '2026-01-01', '{Mon,Tue,Wed}', '{Mon,Wed,Fri}');
      UPDATE asp_enrollments SET contract_days = '{Tue,Wed}';
    `);
    const row = await queryOne(db, 'SELECT contract_days, drop_off_days FROM asp_enrollments');
    expect(row).toEqual({ contract_days: ['Tue', 'Wed'], drop_off_days: ['Wed'] });
    await db.close();
  });
});
