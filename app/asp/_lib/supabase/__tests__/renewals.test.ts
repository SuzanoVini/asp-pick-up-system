import type { PGlite } from '@electric-sql/pglite';
import {
  createTestDatabase,
  ids,
  queryOne,
  studentThree,
  studentTwo,
} from './helpers/testDatabase';

jest.setTimeout(60_000);

const SCHOOL_TWO = '20000000-0000-4000-8000-000000000002';

let db: PGlite;
let thisYear: string;
let nextYear: string;

const texts = async (sql: string) =>
  (await db.query<{ text: string }>(sql)).rows.map((row) => row.text);
/** Every enrollment of a year: child, days from today, status, week, school. */
const enrolled = (year: string) =>
  texts(`SELECT concat_ws(' ', student.name, start_date - asp_today(), end_date - asp_today(),
      enrollment.status, contract_days::text, school.name, closed_reason) AS text
    FROM asp_enrollments enrollment JOIN asp_students student ON student.id = student_id
    JOIN asp_schools school ON school.id = enrollment.school_id
    WHERE school_year_id = '${year}' ORDER BY student.name, start_date`);
const waiting = () =>
  texts(`SELECT concat_ws(' ', child_name, status, intended_days::text, wanted_days::text,
      (school_year_id = '${nextYear}')::text) AS text FROM asp_waitlist ORDER BY created_at, status`);
const theirs = async (student: string, year: string) =>
  (
    await queryOne<{ id: string }>(
      db,
      `SELECT id FROM asp_enrollments WHERE student_id = '${student}' AND school_year_id = '${year}'
       AND status <> 'cancelled' ORDER BY start_date DESC LIMIT 1`
    )
  ).id;
const start = () => db.query('SELECT asp_start_year($1)', [nextYear]);

beforeEach(async () => {
  db = await createTestDatabase();
  await db.exec(`
    DELETE FROM asp_school_years;
    INSERT INTO asp_school_years(starts_on, ends_on) VALUES
      (asp_today() - 200, asp_today() + 60), (asp_today() + 120, asp_today() + 420);
    INSERT INTO auth.users(id) VALUES ('${ids.owner}');
    INSERT INTO user_profiles(id, full_name, role) VALUES ('${ids.owner}', 'Test User', 'owner');
    INSERT INTO asp_schools(id, name, standard_dismissal_time) VALUES
      ('${ids.school}', 'S1', '15:00'), ('${SCHOOL_TWO}', 'S2', '15:10');
    INSERT INTO members(name, birth_date, zp_person_id) VALUES ('Ann', '1-Feb-2018', 'p1');
    INSERT INTO zenplanner_people(person_id, name, birth_date, status)
      VALUES ('p1', 'Ann', '2018-02-01', 'STUDENT');
    INSERT INTO asp_students(id, name, school_id, date_of_birth) VALUES
      ('${ids.student}', 'Ann', '${ids.school}', '2018-02-01'),
      ('${studentTwo}', 'Ben', '${ids.school}', '2017-02-01'),
      ('${studentThree}', 'Cal', '${ids.school}', '2016-02-01');
    INSERT INTO asp_enrollments(student_id, start_date, end_date, contract_days, status) VALUES
      ('${ids.student}', asp_today() - 200, NULL, '{Mon,Wed}', 'active'),
      ('${studentTwo}', asp_today() - 200, NULL, '{Tue}', 'active'),
      ('${studentThree}', asp_today() - 200, asp_today() + 10, '{Tue}', 'active');
    SELECT asp_link_members();
    SELECT set_config('request.jwt.claim.sub', '${ids.owner}', false);`);
  const years = await texts('SELECT id AS text FROM asp_school_years ORDER BY starts_on');
  [thisYear, nextYear] = years as [string, string];
});
afterEach(() => db.close());

describe('starting a school year', () => {
  it('asks everyone enrolled to the end of this one, once', async () => {
    await start();
    await start();
    expect(await enrolled(nextYear)).toEqual([
      'Ann 120 420 pending {Mon,Wed} S1',
      'Ben 120 420 pending {Tue} S1',
    ]);
    // Nothing about today changes, and there is a further year to ask for.
    expect((await enrolled(thisYear)).length).toBe(3);
    expect((await texts('SELECT id AS text FROM asp_school_years')).length).toBe(3);
    expect(
      await texts(`SELECT confirmed_on::text AS text FROM asp_school_year_schools
        WHERE school_year_id = '${nextYear}'`)
    ).toEqual([null, null]);
  });

  it('copies the times over a school whose service was already chosen, and keeps the choice', async () => {
    await db.exec(`INSERT INTO asp_school_year_schools(school_year_id, school_id, service,
        standard_dismissal_time) VALUES ('${nextYear}', '${ids.school}', 'keep', '14:00')`);
    await start();
    expect(
      await texts(`SELECT concat_ws(' ', service, standard_dismissal_time) AS text
        FROM asp_school_year_schools
        WHERE school_year_id = '${nextYear}' AND school_id = '${ids.school}'`)
    ).toEqual(['keep 15:00:00']);
  });

  it('turns what a family already asked for that year into their request', async () => {
    await db.exec(`INSERT INTO asp_waitlist(child_name, date_of_birth, school_id, intended_days,
        school_year_id)
      VALUES ('Ann', '2018-02-01', '${ids.school}', '{Mon,Fri}', '${nextYear}'),
        ('Ben', '2017-02-01', '${ids.school}', '{Tue}', '${nextYear}')`);
    await start();
    expect((await waiting()).sort()).toEqual([
      'Ann waiting {Fri} {Mon,Fri} true',
      'Ben enrolled {Tue} {Tue} true',
    ]);
  });

  it('can be taken back until something is recorded', async () => {
    await start();
    await db.query('SELECT asp_undo_start_year($1)', [nextYear]);
    expect(await enrolled(nextYear)).toEqual([]);
    await start();
    await db.exec(`UPDATE asp_enrollments SET asked_on = asp_today() WHERE status = 'pending'`);
    await expect(db.query('SELECT asp_undo_start_year($1)', [nextYear])).rejects.toThrow(
      'already recorded'
    );
  });

  it('also asks a child who joins this year after it started', async () => {
    await start();
    await db.exec(`UPDATE asp_enrollments SET end_date = asp_today() + 60
      WHERE student_id = '${studentThree}'`);
    expect(await enrolled(nextYear)).toContain('Cal 120 420 pending {Tue} S1');
  });

  it("copies a child's own schedule switched off, to be confirmed", async () => {
    await db.exec(`INSERT INTO asp_calendar_rules(rule_type, target_type, target_student_id,
        start_date, end_date, days_of_week)
      VALUES ('Student Recurring Schedule', 'student', '${ids.student}', asp_today() - 50,
        asp_today() + 300, '{Mon}')`);
    await start();
    expect(
      await texts(`SELECT concat_ws(' ', start_date - asp_today(), end_date - asp_today(),
        is_active, to_confirm) AS text FROM asp_calendar_rules ORDER BY start_date`)
    ).toEqual(['-50 60 t f', '120 420 f t']);
  });
});

describe("a family's answer", () => {
  beforeEach(start);
  const answer = async (student: string, said: string, reason: string | null = null) =>
    db.query('SELECT asp_answer_renewal($1, $2, $3)', [
      await theirs(student, nextYear),
      said,
      reason,
    ]);
  const ask = async (days: string[], school = ids.school) =>
    db.query('SELECT asp_request_change($1, $2, $3)', [
      await theirs(ids.student, nextYear),
      days,
      school,
    ]);

  it('keeps the seat, or frees it with the reason', async () => {
    await answer(ids.student, 'coming');
    await answer(studentTwo, 'not_coming', 'no_reply');
    expect(await enrolled(nextYear)).toEqual([
      'Ann 120 420 active {Mon,Wed} S1',
      'Ben 120 420 cancelled {Tue} S1 no_reply',
    ]);
  });

  it('drops days at once, and puts extra days on the list with the old ones held', async () => {
    await ask(['Mon']);
    expect((await enrolled(nextYear))[0]).toBe('Ann 120 420 pending {Mon} S1');
    expect(await waiting()).toEqual([]);
    // Swapping Monday for Tuesday and Friday: Monday stays until a new day is certain.
    await ask(['Tue', 'Fri']);
    expect((await enrolled(nextYear))[0]).toBe('Ann 120 420 pending {Mon} S1');
    expect(await waiting()).toEqual(['Ann waiting {Tue,Fri} {Tue,Fri} true']);
    const { id } = await queryOne<{ id: string }>(db, 'SELECT id FROM asp_waitlist');
    await db.query('SELECT asp_accept_request($1, $2)', [id, ['Fri']]);
    expect((await enrolled(nextYear))[0]).toBe('Ann 120 420 active {Fri} S1');
    expect(await waiting()).toEqual(['Ann waiting {Tue} {Tue,Fri} true']);
    await db.query('SELECT asp_accept_request($1, $2)', [id, ['Tue']]);
    expect((await enrolled(nextYear))[0]).toBe('Ann 120 420 active {Tue,Fri} S1');
    expect(await waiting()).toEqual(['Ann enrolled {Tue} {Tue,Fri} true']);
  });

  it('moves to another school only once accepted, and not when they decline', async () => {
    await ask(['Mon', 'Wed'], SCHOOL_TWO);
    expect((await enrolled(nextYear))[0]).toBe('Ann 120 420 pending {Mon,Wed} S1');
    const { id } = await queryOne<{ id: string }>(db, 'SELECT id FROM asp_waitlist');
    await db.query('SELECT asp_accept_request($1, $2)', [id, ['Mon', 'Wed']]);
    expect((await enrolled(nextYear))[0]).toBe('Ann 120 420 active {Mon,Wed} S2');
    expect((await enrolled(thisYear))[0]).toBe('Ann -200 60 active {Mon,Wed} S1');
    await ask(['Mon', 'Tue', 'Wed'], SCHOOL_TWO);
    await answer(ids.student, 'not_coming', 'not_returning');
    expect((await waiting()).every((row) => !row.includes('waiting'))).toBe(true);
  });
});

it('changes a running enrollment from tomorrow when a request is accepted this year', async () => {
  await db.query('SELECT asp_request_change($1, $2, $3)', [
    await theirs(ids.student, thisYear),
    ['Mon', 'Wed', 'Fri'],
    ids.school,
  ]);
  const { id } = await queryOne<{ id: string }>(db, 'SELECT id FROM asp_waitlist');
  await db.query('SELECT asp_accept_request($1, $2)', [id, ['Fri']]);
  expect((await enrolled(thisYear)).slice(0, 2)).toEqual([
    'Ann -200 0 active {Mon,Wed} S1',
    'Ann 1 60 active {Mon,Wed,Fri} S1',
  ]);
});

describe('leaving', () => {
  const leave = (day: string, gym: string, next: boolean) =>
    db.query(`SELECT asp_leave('${ids.student}', asp_today() + ${day}, $1, $2)`, [gym, next]);
  const exits = () =>
    texts(`SELECT concat_ws(' ', date - asp_today(), kind, source, undone_reason) AS text
      FROM cancellations ORDER BY date`);
  const email = (day: number) =>
    db.exec(`INSERT INTO cancellations(name, date, source, zp_person_id)
      VALUES ('Ann', asp_today() + ${day}, 'cron', 'p1')`);

  it('sets the last day, tells the gym, and keeps September when they are coming back', async () => {
    await leave('10', 'left', true);
    expect((await enrolled(thisYear))[0]).toBe('Ann -200 10 active {Mon,Wed} S1 left');
    expect(await enrolled(nextYear)).toEqual(['Ann 120 420 pending {Mon,Wed} S1']);
    expect(await exits()).toEqual(['10 left asp']);
    await start();
    expect((await enrolled(nextYear)).length).toBe(2);
    await db.query('SELECT asp_undo_start_year($1)', [nextYear]);
    expect(await enrolled(nextYear)).toEqual(['Ann 120 420 pending {Mon,Wed} S1']);
  });

  it('holds September even for a child already ending early, or who had said no', async () => {
    await start();
    await leave('10', 'left', false);
    expect((await enrolled(nextYear))[0]).toContain('cancelled');
    await leave('8', 'left', true);
    expect((await enrolled(nextYear))[0]).toBe('Ann 120 420 pending {Mon,Wed} S1');
    expect((await exits()).length).toBe(1);
  });

  it('is not asked about September when they are not coming back', async () => {
    await start();
    await leave('55', 'asp_ended', false);
    expect((await enrolled(nextYear))[0]).toBe('Ann 120 420 cancelled {Mon,Wed} S1 not_returning');
  });

  it("stays one record when Zen Planner's email comes with another date", async () => {
    await leave('10', 'asp_ended', false);
    await email(12);
    expect(await exits()).toEqual(['10 asp_ended asp replaced', '12 asp_ended cron']);
    expect((await enrolled(thisYear))[0]).toContain('Ann -200 10 active');
  });

  it('reads a membership that stops as the year ends as finished, not as leaving', async () => {
    await email(60);
    expect(await exits()).toEqual(['60 asp_ended cron']);
    await start();
    expect((await enrolled(nextYear))[0]).toBe('Ann 120 420 pending {Mon,Wed} S1');
  });

  it('leaves any other cancellation email as it came', async () => {
    await email(20);
    expect(await exits()).toEqual(['20 cron']);
  });
});

describe('a child we know on the list', () => {
  it('is linked, and days that were not offered stay on the list after enrolling', async () => {
    await db.exec(`INSERT INTO asp_waitlist(child_name, date_of_birth, school_id, intended_days,
        offered_days, status, school_year_id)
      VALUES ('dee', '2018-05-05', '${ids.school}', '{Mon,Tue}', '{Mon}', 'offered', '${nextYear}'),
        ('ben', '2017-02-01', '${ids.school}', '{Mon}', NULL, 'waiting', '${nextYear}')`);
    expect(
      await texts(`SELECT child_name AS text FROM asp_waitlist WHERE student_id = '${studentTwo}'`)
    ).toEqual(['ben']);
    const { id } = await queryOne<{ id: string }>(
      db,
      `SELECT id FROM asp_waitlist WHERE child_name = 'dee'`
    );
    const enroll = (start: string) =>
      db.exec(`SELECT asp_enroll_from_waitlist('${id}',
        '{"name": "Dee", "date_of_birth": "2018-05-05"}',
        jsonb_build_object('start_date', ${start}, 'contract_days', '["Mon"]'::jsonb), '[]',
        '{"school_id": "${ids.school}"}')`);
    await expect(enroll('asp_today()')).rejects.toThrow('another school year');
    await enroll('asp_today() + 120');
    expect(await enrolled(nextYear)).toEqual(['Dee 120 420 active {Mon} S1']);
    expect(await waiting()).toContain('dee waiting {Tue} {Mon,Tue} true');
  });
});
