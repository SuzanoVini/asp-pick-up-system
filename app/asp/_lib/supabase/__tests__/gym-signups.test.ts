/** @jest-environment node */
import type { PGlite } from '@electric-sql/pglite';
import { kid, seed } from './helpers/routeBoard';
import { ids } from './helpers/testDatabase';

jest.setTimeout(30_000);

let db: PGlite;
const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toLocaleDateString('en-CA', {
    timeZone: 'America/Vancouver',
  });

beforeAll(async () => {
  db = await seed();
  await db.exec('RESET ROLE');
});
beforeEach(async () => {
  await db.exec(`
    SELECT set_config('request.jwt.claim.sub', '${ids.owner}', false);
    TRUNCATE cancellations, signups, members, zenplanner_people, asp_gym_signups, asp_enrollments,
      asp_students CASCADE;
    DELETE FROM asp_school_years;
    INSERT INTO asp_school_years (starts_on, ends_on) VALUES ('${day(-200)}', '${day(100)}'),
      ('${day(170)}', '${day(470)}');
    INSERT INTO asp_students (id, name, school_id) VALUES
      ('${kid(1)}', 'Sam  Test', '${ids.school}'), ('${kid(2)}', 'Ann Test', '${ids.school}')`);
});
afterAll(() => db.close());

const enroll = (from: number, to: number, status = 'active', number = 1) =>
  db.exec(`INSERT INTO asp_enrollments (student_id, start_date, end_date, contract_days, status)
    VALUES ('${kid(number)}', '${day(from)}', '${day(to)}', '{Mon}', '${status}')`);
const typed = (name: string, on: number, membership = 'ASP') =>
  db.exec(`INSERT INTO signups (name, membership, membership_date, first_payment_date)
    VALUES ('${name}', '${membership}', '${day(on)}', '${day(on)}')`);
/** Each sign-up's name and date, and whether someone typed it. */
const signups = async () =>
  (
    await db.query<{ text: string }>(`SELECT concat_ws(' ', name, membership_date - asp_today(),
      CASE WHEN first_payment_date IS NULL THEN 'added' ELSE 'typed' END) AS text
      FROM signups ORDER BY membership_date, name`)
  ).rows.map(({ text }) => text);

describe('enrolling a child', () => {
  it('adds one sign-up, dated today even for a later first day', async () => {
    await enroll(10, 100);
    expect(await signups()).toEqual(['Sam  Test 0 added']);
    await db.exec("UPDATE asp_enrollments SET contract_days = array['Tue']");
    expect(await signups()).toHaveLength(1);
  });

  it('waits until the enrollment is confirmed', async () => {
    await enroll(10, 100, 'pending');
    expect(await signups()).toEqual([]);
    await db.exec(`UPDATE asp_enrollments SET status = 'active'`);
    expect(await signups()).toHaveLength(1);
  });

  it('adds it when next year has been started, which holds a seat for that year too', async () => {
    await db.exec(`UPDATE asp_school_years SET renewals_opened_on = asp_today()
      WHERE starts_on > asp_today()`);
    await enroll(0, 100);
    const periods = await db.query(`SELECT status FROM asp_enrollments ORDER BY start_date`);
    expect(periods.rows).toEqual([{ status: 'active' }, { status: 'pending' }]);
    expect(await signups()).toHaveLength(1);
    await db.exec(`UPDATE asp_enrollments SET status = 'active'`);
    expect(await signups()).toHaveLength(1);
  });

  it('adds nothing when the gym has the sign-up, also under a longer or unevenly typed name', async () => {
    for (const name of ['sam test ', 'Samuel Test']) {
      await db.exec('DELETE FROM asp_enrollments; DELETE FROM signups');
      await typed(name, -20);
      await enroll(0, 100);
      expect(await signups()).toHaveLength(1);
    }
  });

  it("isn't fooled by a sibling or by another membership", async () => {
    await typed('Ann Test', -20);
    await typed('Sam Test', -20, 'Legacy');
    await enroll(0, 100);
    expect(await signups()).toContain('Sam  Test 0 added');
  });

  it('adds nothing for a renewal over the summer or a change of days', async () => {
    await enroll(-100, 20);
    await enroll(21, 100);
    await enroll(170, 470);
    expect(await signups()).toHaveLength(1);
  });

  it('adds another for a child who left and comes back', async () => {
    await enroll(-150, -60);
    await db.exec(`UPDATE asp_enrollments SET closed_reason = 'not_returning'`);
    await enroll(0, 100);
    expect(await signups()).toEqual(['Sam  Test -150 added', 'Sam  Test 0 added']);
  });

  it('adds one after a gym cancellation, though an older sign-up is there', async () => {
    await typed('Sam Test', -150);
    await db.exec(`INSERT INTO cancellations (name, date) VALUES ('Sam Test', '${day(-60)}')`);
    await enroll(0, 100);
    expect(await signups()).toEqual(['Sam Test -150 typed', 'Sam  Test 0 added']);
  });
});

it('gives way to a sign-up typed or imported later', async () => {
  await enroll(0, 100);
  await typed('Ann Test', 1);
  expect(await signups()).toHaveLength(2);
  await typed('Sam Test', 1);
  expect(await signups()).toEqual(['Ann Test 1 typed', 'Sam Test 1 typed']);
});

it('gives way to one typed with a first day far ahead', async () => {
  await enroll(200, 470);
  await typed('Sam Test', 200);
  expect(await signups()).toEqual(['Sam Test 200 typed']);
});

it('keeps the earlier sign-up when one is typed for a child who comes back', async () => {
  await enroll(-150, -60);
  await typed('Sam Test', 0);
  expect(await signups()).toEqual(['Sam  Test -150 added', 'Sam Test 0 typed']);
});

it('is taken back with an enrollment that never began, unless worked on at the gym', async () => {
  await enroll(10, 100);
  await db.exec(`UPDATE asp_enrollments SET status = 'cancelled'`);
  expect(await signups()).toEqual([]);
  await db.exec(`UPDATE asp_enrollments SET status = 'active'`);
  await db.exec(`UPDATE signups SET first_payment_date = '${day(1)}', updated_at = now()`);
  await db.exec('DELETE FROM asp_enrollments');
  expect(await signups()).toEqual(['Sam  Test 0 typed']);
});

it('stays when a child leaves after having started', async () => {
  await enroll(-30, 100);
  await db.exec('UPDATE asp_gym_signups SET made_on = made_on - 30');
  await db.exec(`UPDATE asp_enrollments SET status = 'cancelled'`);
  expect(await signups()).toHaveLength(1);
});

it('says so on the dashboard until the first payment date is filled in', async () => {
  const kinds = async () =>
    (await db.query<{ n: { kind: string }[] }>('SELECT asp_gym_notices() n')).rows[0]?.n
      .map(({ kind }) => kind)
      .filter((kind) => kind === 'signup_added');
  await enroll(0, 100);
  expect(await kinds()).toHaveLength(1);
  await db.exec(`UPDATE signups SET first_payment_date = '${day(0)}'`);
  expect(await kinds()).toEqual([]);
});
