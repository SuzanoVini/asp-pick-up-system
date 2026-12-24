/** @jest-environment node */
import type { PGlite } from '@electric-sql/pglite';
import { ownerMessage } from '@/asp/_lib/supabase/errors';
import { kid, seed } from './helpers/routeBoard';
import { ids } from './helpers/testDatabase';

jest.setTimeout(30_000);

let db: PGlite;
beforeAll(async () => {
  db = await seed();
  await db.exec('RESET ROLE');
});
beforeEach(() => db.exec('BEGIN'));
afterEach(() => db.exec('ROLLBACK'));
afterAll(() => db.close());

/** What the owner reads when the save is refused, or 'saved'. */
async function attempt(sql: string) {
  await db.exec('SAVEPOINT attempt');
  try {
    await db.exec(sql);
    return 'saved';
  } catch (error) {
    await db.exec('ROLLBACK TO attempt');
    return ownerMessage(error);
  }
}
const child = (name: string, born: string | null) =>
  `INSERT INTO asp_students (name, school_id, date_of_birth)
    VALUES ('${name}', '${ids.school}', ${born ? `'${born}'` : 'NULL'})`;
const waiting = (name: string, born: string | null) =>
  `INSERT INTO asp_waitlist (child_name, date_of_birth) VALUES ('${name}', ${born ? `'${born}'` : 'NULL'})`;
const count = async (sql: string) => (await db.query(sql)).rows.length;

it('refuses a second of the same thing, whatever its capitals and spaces', async () => {
  const parent = (name: string) =>
    `INSERT INTO asp_guardians (student_id, name) VALUES ('${kid(1)}', '${name}')`;
  await db.exec(parent('Pat Test'));
  expect(await attempt(parent(' pat  test'))).toBe(
    'That child already has a parent with that name.'
  );
  expect(await attempt(`INSERT INTO asp_schools (name) VALUES ('school  one ')`)).toBe(
    'There is already a school with that name.'
  );
  expect(
    await attempt(`INSERT INTO asp_vehicles (name, total_seats, kids_seats) VALUES ('VAN', 6, 4)`)
  ).toBe('There is already a vehicle with that name.');
  expect(
    await attempt(`INSERT INTO asp_staff (name, capabilities) VALUES ('driver one', '{driver}')`)
  ).toMatch('already someone with that name');
});

it('refuses the same licence plate typed another way', async () => {
  const car = (name: string, plate: string) =>
    `INSERT INTO asp_vehicles (name, total_seats, kids_seats, license_plate) VALUES ('${name}', 6, 4, '${plate}')`;
  await db.exec(car('Bus', 'TST 001'));
  expect(await attempt(car('Bus 2', 'tst-001'))).toBe(
    'There is already a vehicle with that licence plate.'
  );
});

it('lets a name be used again once the old van or person is no longer active', async () => {
  await db.exec(`UPDATE asp_vehicles SET is_active = false`);
  expect(
    await attempt(`INSERT INTO asp_vehicles (name, total_seats, kids_seats) VALUES ('Van', 6, 4)`)
  ).toBe('saved');
});

it('tells children of one name apart by their birth date', async () => {
  await db.exec(child('Sam Test', '2018-01-01'));
  expect(await attempt(child('sam  test', '2018-01-01'))).toMatch('with the same birth date');
  expect(await attempt(child('Sam Test', null))).toMatch('Enter the birth date');
  expect(await attempt(child('Sam Test', '2019-05-05'))).toBe('saved');
  expect(await attempt(child('Kid 1', '2019-05-05'))).toMatch('Add it on their page first');
  expect(await attempt(`UPDATE asp_students SET name = 'Kid 1' WHERE name = 'Kid 2'`)).toMatch(
    'already here'
  );
});

it('links a gym member to one child only', async () => {
  await db.exec(`INSERT INTO members (id, name) VALUES ('${ids.student}', 'Kid 1');
    UPDATE asp_students SET member_id = '${ids.student}' WHERE name = 'Kid 1'`);
  expect(
    await attempt(`UPDATE asp_students SET member_id = '${ids.student}' WHERE name = 'Kid 2'`)
  ).toBe('Another child is already linked to that gym member.');
});

it('keeps one place on a year waitlist for each child', async () => {
  await db.exec(waiting('Sam Test', '2018-01-01'));
  expect(await attempt(waiting('SAM TEST', null))).toMatch('already on the waitlist');
  expect(await attempt(waiting('Sam Test', '2019-05-05'))).toBe('saved');
  await db.exec(`UPDATE asp_waitlist SET status = 'declined'`);
  expect(await attempt(waiting('Sam Test', '2018-01-01'))).toBe('saved');
  expect(
    await attempt(`UPDATE asp_waitlist SET status = 'waiting' WHERE status = 'declined'
      AND date_of_birth = '2018-01-01'`)
  ).toMatch('already on the waitlist');
});

it('moves the families waiting for a school to it once it is added', async () => {
  await db.exec(`INSERT INTO asp_school_prospects (id, name, address, dismissal_time)
      VALUES ('${ids.student}', 'School Three', '3 Test Street', '15:00');
    INSERT INTO asp_waitlist (child_name, prospect_id) VALUES ('Sam Test', '${ids.student}');
    INSERT INTO asp_schools (name) VALUES ('school three')`);
  expect(
    await count(`SELECT 1 FROM asp_waitlist entry JOIN asp_schools school ON school.id = entry.school_id
      WHERE school.name = 'school three' AND entry.prospect_id IS NULL`)
  ).toBe(1);
});

it('refuses the same rule twice, and marks the same absence once', async () => {
  const holiday = `INSERT INTO asp_calendar_rules (rule_type, target_type, start_date, end_date)
    VALUES ('District-Wide Break', 'all', '2099-01-01', '2099-01-02')`;
  await db.exec(holiday);
  expect(await attempt(holiday)).toBe('That rule is already there.');
  await db.exec(`SELECT set_config('request.jwt.claim.sub', '${ids.owner}', true)`);
  const absent = `SELECT asp_mark_absent(ARRAY['${kid(1)}']::uuid[], '2099-01-05', '2099-01-05')`;
  await db.exec(absent);
  expect(await attempt(absent)).toBe('saved');
  expect(await count(`SELECT 1 FROM asp_calendar_rules WHERE target_type = 'student'`)).toBe(1);
});

it('asks about two children who may be one, until each is linked to a gym member', async () => {
  await db.exec(`SELECT set_config('request.jwt.claim.sub', '${ids.owner}', true);
    ${child('Sam Test', '2018-01-01')}; ${child('Samuel Test', '2018-01-01')};
    ${child('Ann Test', '2018-01-01')}`);
  const { rows } = await db.query<{ n: { kind: string; name: string }[] }>(
    'SELECT asp_gym_notices() n'
  );
  expect(rows[0]?.n.filter(({ kind }) => kind === 'same_child')).toHaveLength(1);
});

it('swaps the automatic sign-up for the same one typed at the gym', async () => {
  await db.exec(`CREATE UNIQUE INDEX one_signup ON signups (lower(trim(name)), membership, membership_date);
    INSERT INTO signups (name, membership, membership_date) SELECT name, 'ASP', asp_today() FROM asp_students
      WHERE name = 'Kid 1'`);
  expect(await count(`SELECT 1 FROM signups WHERE name = 'Kid 1'`)).toBe(1);
});
