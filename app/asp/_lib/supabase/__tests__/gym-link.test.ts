/** @jest-environment node */
import type { PGlite } from '@electric-sql/pglite';
import { kid, seed } from './helpers/routeBoard';
import { ids } from './helpers/testDatabase';

jest.setTimeout(30_000);

let db: PGlite;
const YEAR_END = '2099-06-30';

const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toLocaleDateString('en-CA', {
    timeZone: 'America/Vancouver',
  });
const all = async <T>(sql: string) => (await db.query<T>(sql)).rows;

beforeAll(async () => {
  db = await seed();
  await db.exec('RESET ROLE');
});
beforeEach(async () => {
  await db.exec(`
    SELECT set_config('request.jwt.claim.sub', '${ids.owner}', false);
    TRUNCATE cancellations, signups, members, zenplanner_people, asp_gym_exits, asp_gym_ends, asp_enrollments,
      asp_students CASCADE;
    INSERT INTO asp_students (id, name, school_id) VALUES ('${kid(1)}', 'Kid 1', '${ids.school}');
    DELETE FROM asp_school_years;
    INSERT INTO asp_school_years (starts_on, ends_on) VALUES ('${day(-200)}', '${YEAR_END}');
    UPDATE asp_students SET date_of_birth = '2019-02-03';
    INSERT INTO asp_enrollments (student_id, start_date, end_date, contract_days, status)
      VALUES ('${kid(1)}', '${day(-90)}', '${YEAR_END}', '{Mon}', 'active');
    INSERT INTO members (id, name, birth_date, zp_person_id)
      VALUES ('${ids.student}', 'Kid 1', '3-Feb-2019', 'p1');
    INSERT INTO zenplanner_people (person_id, name, birth_date, status)
      VALUES ('p1', 'Kid 1', '2019-02-03', 'STUDENT');
  `);
});
afterAll(async () => {
  await db.close();
});

async function cancel(lastDay: number, extra: Record<string, string> = {}) {
  const row = { name: 'Kid 1', date: day(lastDay), source: 'cron', zp_person_id: 'p1', ...extra };
  await db.exec(`INSERT INTO cancellations (${Object.keys(row).join()})
    VALUES (${Object.values(row)
      .map((value) => `'${value}'`)
      .join()})`);
}

/** The last day, whether they count as a current child, and what the link says. */
async function state() {
  const [row] = await all<{ e: string; s: string; x: string | null }>(`
    SELECT end_date::text e, student.status s, (SELECT string_agg(state, '+' ORDER BY cancelled_for) FROM asp_gym_exits) x
    FROM asp_enrollments JOIN asp_students student ON student.id = student_id`);
  return [row?.e, row?.s, row?.x];
}
const apply = () => db.query('SELECT asp_apply_gym_exits()');
/** Moves the recorded last day into the past, as if time had gone by. */
async function daysPass(days: number) {
  await db.exec(`
    ALTER TABLE cancellations DISABLE TRIGGER USER;
    UPDATE cancellations SET date = date - ${days};
    ALTER TABLE cancellations ENABLE TRIGGER USER;
    UPDATE asp_enrollments SET end_date = end_date - ${days} WHERE end_date <> '${YEAR_END}';
    UPDATE asp_gym_ends SET written_end = written_end - ${days} WHERE written_end <> '${YEAR_END}';
    UPDATE asp_gym_exits SET last_day = last_day - ${days}, cancelled_for = cancelled_for - ${days};`);
}

it('links a child to the member with the same name and birth date only', async () => {
  await db.exec(`UPDATE asp_students SET date_of_birth = '2018-01-01', member_id = NULL`);
  await apply();
  expect(await all('SELECT member_id FROM asp_students')).toEqual([{ member_id: null }]);
  await db.exec(`UPDATE asp_students SET date_of_birth = '2019-02-03'`);
  await apply();
  expect(await all('SELECT member_id FROM asp_students')).toEqual([{ member_id: ids.student }]);
});

const drop = () => db.exec(`UPDATE zenplanner_people SET status = 'ALUMNI', left_at = now()`);
const known = (daysAgo: number) =>
  db.exec(`UPDATE cancellations SET created_at = now() - interval '${daysAgo} days'`);

it('stays on the routes until Zen Planner drops them the morning after', async () => {
  await cancel(3);
  expect(await state()).toEqual([YEAR_END, 'active', 'leaving']);
  await daysPass(4);
  await known(20);
  await drop();
  expect(await state()).toEqual([day(-1), 'former', 'ended']);
});

it('loses no day when the cancellation is quietly undone', async () => {
  await cancel(3, { kind: 'left' });
  expect((await state())[0]).toBe(YEAR_END);
  await daysPass(4);
  expect((await state())[0]).toBe(YEAR_END);
  await apply();
  expect(await state()).toEqual([YEAR_END, 'active', 'unsure']);
  // Dropped late after all: off from tomorrow, never on the day the news arrives.
  await drop();
  expect(await state()).toEqual([day(0), 'active', 'ended']);
});

it('puts them back at once when reinstated, but not when they rejoin later', async () => {
  await cancel(-1);
  await drop();
  expect((await state())[0]).toBe(day(0));
  await db.exec(`UPDATE zenplanner_people SET status = 'STUDENT', returned_at = now()`);
  expect(await state()).toEqual([YEAR_END, 'active', 'unsure']);
  await drop();
  await db.exec(
    `UPDATE zenplanner_people SET status = 'STUDENT', returned_at = now() + interval '30 days'`
  );
  expect(await state()).toEqual([day(0), 'active', 'ended']);
});

it('gets it right whatever order the news arrives in', async () => {
  // The first word about this person is that they were dropped.
  await db.exec('DELETE FROM zenplanner_people');
  await cancel(-1);
  expect((await state())[0]).toBe(YEAR_END);
  await db.exec(`INSERT INTO zenplanner_people (person_id, name, birth_date, status)
    VALUES ('p1', 'Kid 1', '2019-02-03', 'ALUMNI')`);
  expect(await state()).toEqual([day(0), 'active', 'ended']);

  // Dropped and rejoined long before the email was read: still a new start.
  await db.exec(`DELETE FROM cancellations; DELETE FROM asp_gym_exits;
    UPDATE zenplanner_people SET status = 'STUDENT', left_at = now() - interval '40 days',
      returned_at = now() - interval '20 days'`);
  await cancel(-41);
  expect(await state()).toEqual([day(0), 'active', 'ended']);

  // Dropped before this enrollment began, and Zen Planner hasn't caught up yet.
  await db.exec(`DELETE FROM cancellations; DELETE FROM asp_gym_exits;
    UPDATE zenplanner_people SET status = 'ALUMNI', left_at = now() - interval '200 days'`);
  await cancel(10);
  expect(await state()).toEqual([YEAR_END, 'active', 'leaving']);
});

it('keeps them on the day a cancellation arrives late', async () => {
  await db.exec(`UPDATE zenplanner_people SET status = 'ALUMNI'`);
  await cancel(-3);
  expect(await state()).toEqual([day(0), 'active', 'ended']);
  await apply();
  expect(await state()).toEqual([day(0), 'active', 'ended']);
});

it('acts on a cancellation imported months late', async () => {
  await db.exec(`UPDATE zenplanner_people SET status = 'ALUMNI'`);
  await cancel(-75);
  expect(await state()).toEqual([day(0), 'active', 'ended']);
});

it('gives the enrollment back when it is undone, deleted or was another membership', async () => {
  await cancel(10, { kind: 'asp_ended' });
  await db.exec(`UPDATE cancellations SET undone_on = '${day(0)}'`);
  expect(await state()).toEqual([YEAR_END, 'active', 'returned']);
  await db.exec('UPDATE cancellations SET undone_on = NULL');
  expect(await state()).toEqual([day(10), 'active', 'ended']);
  await db.exec(`UPDATE cancellations SET kind = 'regular_ended'`);
  expect(await state()).toEqual([YEAR_END, 'active', 'returned']);
  await db.exec(`UPDATE cancellations SET kind = 'asp_ended'`);
  expect(await state()).toEqual([day(10), 'active', 'ended']);
  await db.exec('DELETE FROM cancellations');
  expect(await state()).toEqual([YEAR_END, 'active', 'returned']);
});

it('brings a former student back when a cancellation is undone after the last day', async () => {
  await cancel(3, { kind: 'asp_ended' });
  await daysPass(4);
  await apply();
  expect(await state()).toEqual([day(-1), 'former', 'ended']);
  await db.exec(`UPDATE cancellations SET undone_on = '${day(0)}'`);
  expect(await state()).toEqual([YEAR_END, 'active', 'returned']);
});

it('follows a corrected date', async () => {
  await cancel(10, { kind: 'asp_ended' });
  await db.exec(`UPDATE cancellations SET date = '${day(20)}'`);
  expect(await state()).toEqual([day(20), 'active', 'ended']);
  await db.exec(`UPDATE cancellations SET date = '${day(5)}'`);
  expect(await state()).toEqual([day(5), 'active', 'ended']);
});

it('leaves a last day the owner has set by hand', async () => {
  await cancel(10, { kind: 'asp_ended' });
  await db.exec(`UPDATE asp_enrollments SET end_date = '${day(15)}'`);
  await db.exec(`UPDATE cancellations SET undone_on = '${day(0)}'`);
  expect(await state()).toEqual([day(15), 'active', 'owner']);
});

it('leaves it too when it was set while the cancellation was unclear', async () => {
  await cancel(3);
  await daysPass(4);
  await apply();
  await db.exec(`UPDATE asp_enrollments SET end_date = '${day(30)}'`);
  await db.exec(`UPDATE zenplanner_people SET status = 'ALUMNI'`);
  expect(await state()).toEqual([day(30), 'active', 'owner']);
});

it('keeps the second last day when the first of two cancellations is undone', async () => {
  await cancel(10, { kind: 'asp_ended' });
  await cancel(20, { kind: 'asp_ended' });
  expect(await state()).toEqual([day(10), 'active', 'ended+ended']);
  await db.exec(`UPDATE cancellations SET undone_on = '${day(0)}' WHERE date = '${day(10)}'`);
  expect(await state()).toEqual([day(20), 'active', 'returned+ended']);
  await db.exec(`UPDATE cancellations SET undone_on = '${day(0)}'`);
  expect(await state()).toEqual([YEAR_END, 'active', 'returned+returned']);
});

it('still gives it back months later, or when the date is cleared', async () => {
  await cancel(3, { kind: 'asp_ended' });
  await daysPass(80);
  await db.exec(`UPDATE cancellations SET undone_on = '${day(0)}'`);
  expect(await state()).toEqual([YEAR_END, 'active', 'returned']);
  await db.exec(`UPDATE cancellations SET undone_on = NULL, date = '${day(5)}'`);
  expect((await state())[0]).toBe(day(5));
  await db.exec('UPDATE cancellations SET date = NULL');
  expect(await state()).toEqual([YEAR_END, 'active', 'returned']);
});

it('gives it back up to a new enrollment made in the meantime', async () => {
  await cancel(10, { kind: 'asp_ended' });
  await db.exec(`INSERT INTO asp_enrollments (student_id, start_date, end_date, contract_days, status)
    VALUES ('${kid(1)}', '${day(40)}', '${YEAR_END}', '{Tue}', 'active')`);
  await db.exec(`UPDATE cancellations SET undone_on = '${day(0)}'`);
  expect(await all('SELECT end_date::text e FROM asp_enrollments ORDER BY start_date')).toEqual([
    { e: day(39) },
    { e: YEAR_END },
  ]);
});

it('ignores a cancellation after the enrollment ends and one for someone else', async () => {
  await cancel(10, { name: 'Other', zp_person_id: 'p2' });
  await db.exec(`UPDATE asp_enrollments SET end_date = '${day(5)}'`);
  await cancel(10);
  expect(await state()).toEqual([day(5), 'active', null]);
});

it('expects everyone back when a school year simply ends', async () => {
  await db.exec(`
    UPDATE asp_enrollments SET end_date = '${day(-1)}';
    UPDATE asp_school_years SET ends_on = '${day(-1)}';
    SELECT asp_refresh_student_status();`);
  expect((await state())[1]).toBe('pending');
});

it('never lets a pick-up problem stop the gym from saving', async () => {
  await db.exec('ALTER TABLE asp_gym_exits RENAME TO broken');
  await cancel(10);
  await db.exec('ALTER TABLE broken RENAME TO asp_gym_exits');
  expect(await all('SELECT count(*)::int n FROM cancellations')).toEqual([{ n: 1 }]);
});

it('tells the owner, and only the owner', async () => {
  await cancel(10);
  await db.exec(`INSERT INTO signups (name, membership, membership_date)
    VALUES ('New Family', 'ASP', '${day(-2)}'), ('Kid 1', 'ASP', '${day(-2)}')`);
  expect(await all('SELECT asp_gym_notices() n')).toEqual([
    {
      n: [
        { kind: 'leaving', name: 'Kid 1', student_id: kid(1), on_date: day(10) },
        { kind: 'signed_up', name: 'New Family', student_id: null, on_date: day(-2) },
      ],
    },
  ]);
  await db.exec(`SELECT set_config('request.jwt.claim.sub', '', false)`);
  await expect(db.query('SELECT asp_gym_notices()')).rejects.toThrow('Not authorized');
});

it('asks what a cancellation meant for a child in the program only', async () => {
  const waiting = async () => {
    const [row] = await all<{ n: number }>(
      `SELECT jsonb_array_length(cancellation_alerts()->'needs_details') n`
    );
    return row?.n;
  };
  await cancel(10, { name: 'Someone Else', zp_person_id: 'p9' });
  expect(await waiting()).toBe(0);
  await cancel(10);
  expect(await waiting()).toBe(1);
});
