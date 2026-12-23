import type { PGlite } from '@electric-sql/pglite';
import { type DatedRows, rowsOn } from '@/asp/_lib/services/attendance/on-date';
import {
  applyMigrations,
  createEmptyDatabase,
  createTestDatabase,
  ids,
  queryOne,
} from './helpers/testDatabase';

jest.setTimeout(60_000);

const NEW = '20261225010000';
const SCHOOL_TWO = '20000000-0000-4000-8000-000000000002';
const PEOPLE = `
  INSERT INTO auth.users(id) VALUES ('${ids.owner}');
  INSERT INTO user_profiles(id, full_name, role) VALUES ('${ids.owner}', 'Test User', 'owner');
  INSERT INTO asp_schools(id, name, standard_dismissal_time) VALUES
    ('${ids.school}', 'School One', '15:00'), ('${SCHOOL_TWO}', 'School Two', '15:10');
  INSERT INTO asp_students(id, name, school_id, dismissal_time, first_pickup_date)
    VALUES ('${ids.student}', 'Kid 1', '${ids.school}', '14:45', '2026-09-08');`;

const texts = async (db: PGlite, sql: string) =>
  (await db.query<{ text: string }>(sql)).rows.map((row) => row.text);
const ENROLLMENTS = `SELECT concat_ws(' ', start_date, end_date, status, contract_days::text,
  (SELECT name FROM asp_schools WHERE id = school_id), dismissal_time) AS text
  FROM asp_enrollments ORDER BY start_date`;

describe('moving to school years', () => {
  it("gives each enrollment its year and how the child attends, from the program's dates", async () => {
    const db = await createEmptyDatabase();
    await applyMigrations(db, (name) => name < NEW);
    await db.exec(`${PEOPLE}
      INSERT INTO asp_settings(key, value) VALUES
        ('program_start', '"2026-09-01"'), ('program_end', '"2027-06-25"')
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
      INSERT INTO asp_enrollments(student_id, start_date, end_date, contract_days, status) VALUES
        ('${ids.student}', '2025-09-02', '2026-06-26', '{Tue}', 'active'),
        ('${ids.student}', '2026-08-20', NULL, '{Mon}', 'active');`);
    await applyMigrations(db, (name) => name >= NEW);
    expect(
      await texts(
        db,
        `SELECT concat_ws(' ', starts_on, ends_on, dates_confirmed) AS text
         FROM asp_school_years ORDER BY 1`
      )
    ).toEqual(['2025-09-01 2026-06-30 t', '2026-09-01 2027-06-25 t', '2027-09-01 2028-06-30 f']);
    expect(await texts(db, ENROLLMENTS)).toEqual([
      '2025-09-02 2026-06-26 active {Tue} School One 14:45:00',
      '2026-09-01 2027-06-25 active {Mon} School One 14:45:00',
    ]);
    expect(
      await texts(db, `SELECT key AS text FROM asp_settings WHERE key LIKE 'program%'`)
    ).toEqual([]);
    await db.close();
  });
});

it('stops rather than lose days of an earlier school year', async () => {
  const db = await createEmptyDatabase();
  await applyMigrations(db, (name) => name < NEW);
  await db.exec(`${PEOPLE}
    INSERT INTO asp_enrollments(student_id, start_date, contract_days, status)
      VALUES ('${ids.student}', '2025-09-02', '{Mon}', 'active');`);
  await expect(applyMigrations(db, (name) => name >= NEW)).rejects.toThrow('split them first');
  await db.close();
});

describe('a child across two school years', () => {
  let db: PGlite;
  let year: string;
  beforeEach(async () => {
    db = await createTestDatabase();
    // This year runs around today, whenever the test runs. The next follows a summer.
    await db.exec(`
      DELETE FROM asp_school_years;
      INSERT INTO asp_school_years(starts_on, ends_on) VALUES
        (asp_today() - 100, asp_today() + 100), (asp_today() + 160, asp_today() + 460);
      ${PEOPLE}
      UPDATE asp_students SET first_pickup_date = NULL;
      INSERT INTO asp_enrollments(student_id, start_date, contract_days, status) VALUES
        ('${ids.student}', asp_today() - 100, '{Mon,Wed}', 'active'),
        ('${ids.student}', asp_today() + 160, '{Mon}', 'pending');`);
    year = (await queryOne<{ id: string }>(db, 'SELECT asp_current_year() AS id')).id;
    await db.exec(`SELECT set_config('request.jwt.claim.sub', '${ids.owner}', false)`);
  });
  afterEach(() => db.close());

  const schools = () =>
    texts(
      db,
      `SELECT concat_ws(' ', status, (SELECT name FROM asp_schools WHERE id = school_id)) AS text
       FROM asp_enrollments ORDER BY start_date`
    );
  const update = (alsoNext: boolean) =>
    db.query('SELECT asp_update_child($1, $2, $3, $4)', [
      ids.student,
      year,
      JSON.stringify({ name: 'Kid One', school_id: SCHOOL_TWO }),
      alsoNext,
    ]);
  const standing = async () => {
    await db.exec('SELECT asp_refresh_statuses()');
    return (await queryOne<{ status: string }>(db, 'SELECT status FROM asp_students')).status;
  };

  it("changes this year's school, and next year's only when asked", async () => {
    await update(false);
    expect(await schools()).toEqual(['active School Two', 'pending School One']);
    // A further period of next year follows that year's school, not today's.
    await db.exec(`UPDATE asp_enrollments SET end_date = asp_today() + 200 WHERE status = 'pending';
      INSERT INTO asp_enrollments(student_id, start_date, contract_days, status)
        VALUES ('${ids.student}', asp_today() + 201, '{Tue}', 'cancelled')`);
    expect((await schools()).at(-1)).toBe('cancelled School One');
    await db.exec(`DELETE FROM asp_enrollments WHERE status = 'cancelled'`);
    await update(true);
    expect(await schools()).toEqual(['active School Two', 'pending School Two']);
    // The child's own record shows how they attend now.
    expect(await queryOne(db, 'SELECT name, school_id FROM asp_students')).toEqual({
      name: 'Kid One',
      school_id: SCHOOL_TWO,
    });
  });

  it('keeps the days already gone when something changes from a date', async () => {
    await db.exec(`SELECT asp_change_enrollment(
      (SELECT id FROM asp_enrollments ORDER BY start_date LIMIT 1), asp_today(),
      '{"school_id": "${SCHOOL_TWO}", "contract_days": ["Fri"]}')`);
    expect(
      await texts(
        db,
        `SELECT concat_ws(' ', start_date - asp_today(), end_date - asp_today(), contract_days::text) AS text
         FROM asp_enrollments ORDER BY start_date`
      )
    ).toEqual(['-100 -1 {Mon,Wed}', '0 100 {Fri}', '160 460 {Mon}']);
    expect(await schools()).toEqual([
      'active School One',
      'active School Two',
      'pending School One',
    ]);
  });

  it('is current this year, next year once this one ends early, and former when neither', async () => {
    expect(await standing()).toBe('active');
    const [first] = await texts(db, 'SELECT id AS text FROM asp_enrollments ORDER BY start_date');
    await db.exec(`UPDATE asp_enrollments SET end_date = asp_today() - 1 WHERE id = '${first}'`);
    expect(await standing()).toBe('pending');
    await db.exec(`UPDATE asp_enrollments SET status = 'cancelled' WHERE id <> '${first}'`);
    expect(await standing()).toBe('former');
  });

  it('expects everyone back in the summer until renewals start', async () => {
    await db.exec(`
      DELETE FROM asp_enrollments WHERE status = 'pending';
      UPDATE asp_enrollments SET end_date = asp_today() - 1;
      UPDATE asp_school_years SET ends_on = asp_today() - 1 WHERE id = '${year}'`);
    expect(await standing()).toBe('pending');
    await db.exec(`UPDATE asp_school_years SET renewals_opened_on = asp_today()
      WHERE starts_on > asp_today()`);
    expect(await standing()).toBe('former');
  });

  it('refuses dates outside a year, two answers for one day, and a year that is over', async () => {
    const insert = (start: string, status = 'active') =>
      db.exec(`INSERT INTO asp_enrollments(student_id, start_date, contract_days, status)
        VALUES ('${ids.student}', ${start}, '{Mon}', '${status}')`);
    await expect(insert('asp_today() + 120')).rejects.toThrow('not in a school year');
    await expect(insert('asp_today() + 200')).rejects.toThrow('asp_enrollments_no_overlap');
    await db.exec(`UPDATE asp_enrollments SET end_date = asp_today() - 1 WHERE status = 'active';
      UPDATE asp_school_years SET ends_on = asp_today() - 1 WHERE id = '${year}'`);
    await expect(update(false)).rejects.toThrow('only be read');
  });

  it("moves who starts and ends on a year's days with them", async () => {
    await db.query(
      `SELECT asp_save_year($1, jsonb_build_object('starts_on', asp_today() - 90,
      'ends_on', asp_today() + 120))`,
      [year]
    );
    expect(
      await texts(
        db,
        `SELECT concat_ws(' ', start_date - asp_today(), end_date - asp_today()) AS text
         FROM asp_enrollments ORDER BY start_date`
      )
    ).toEqual(['-90 120', '160 460']);
  });

  it('lists the same children, as they are, in the app and on the sheets', async () => {
    await db.exec(`
      UPDATE asp_enrollments SET status = 'active', school_id = '${SCHOOL_TWO}'
        WHERE status = 'pending';
      SELECT asp_change_enrollment((SELECT id FROM asp_enrollments ORDER BY start_date LIMIT 1),
        asp_today() + 30, '{"school_id": "${SCHOOL_TWO}"}');
      UPDATE asp_enrollments SET end_date = asp_today() + 20
        WHERE end_date = asp_today() + 29;`);
    // Dates as text, as the app receives them.
    const all = async <T>(table: string) =>
      (await db.query<{ row: T }>(`SELECT to_jsonb(item) AS row FROM ${table} item`)).rows.map(
        ({ row }) => row
      );
    const rows: DatedRows = {
      students: await all('asp_students'),
      enrollments: await all(`(SELECT * FROM asp_enrollments WHERE status = 'active')`),
      schools: await all('asp_schools'),
      years: await all('asp_school_years'),
      yearSchools: await all('asp_school_year_schools'),
    };
    const seen = new Set<string>();
    for (const offset of [-101, -100, 0, 20, 21, 29, 30, 100, 101, 159, 160, 460, 461]) {
      const { date } = await queryOne<{ date: string }>(
        db,
        `SELECT (asp_today() + ${offset})::text AS date`
      );
      const sheet = await texts(
        db,
        `SELECT school_id::text AS text FROM asp_children_on('${date}')`
      );
      expect(rowsOn(rows, date).students.map((student) => student.school_id)).toEqual(sheet);
      seen.add(sheet.join());
    }
    expect(seen).toEqual(new Set(['', ids.school, SCHOOL_TWO]));
  });
});
