import type { PGlite } from '@electric-sql/pglite';
import { createTestDatabase, ids, queryOne } from './helpers/testDatabase';

jest.setTimeout(60_000);

let db: PGlite;
let thisYear: string;
let nextYear: string;

const texts = async (sql: string) =>
  (await db.query<{ text: string }>(sql)).rows.map((row) => row.text);
const add = async (name: string, year: string, more: { days?: string; place?: number } = {}) =>
  (
    await queryOne<{ id: string }>(
      db,
      `INSERT INTO asp_waitlist(child_name, school_id, intended_days, school_year_id, manual_position)
       VALUES ('${name}', '${ids.school}', '${more.days ?? '{Mon,Tue}'}', '${year}',
         ${more.place ?? 'NULL'}) RETURNING id`
    )
  ).id;
const stamp = async (year: string) =>
  (await queryOne<{ text: string }>(db, `SELECT asp_seats_stamp('${year}') AS text`)).text;
const offer = async (id: string, days: string, seen: string, place: number | null = null) =>
  (
    await queryOne<{ ok: boolean }>(
      db,
      `SELECT asp_offer_place('${id}', '${days}', asp_today() + 7, '${seen}', ${place}) AS ok`
    )
  ).ok;
const list = (year: string) =>
  texts(`SELECT concat_ws(' ', child_name, status, offered_days::text, manual_position,
      CASE WHEN carried_over THEN 'carried' END) AS text
    FROM asp_waitlist WHERE school_year_id = '${year}' ORDER BY child_name`);

beforeEach(async () => {
  db = await createTestDatabase();
  await db.exec(`
    DELETE FROM asp_school_years;
    INSERT INTO asp_school_years(starts_on, ends_on) VALUES
      (asp_today() - 200, asp_today() + 60), (asp_today() + 120, asp_today() + 420);
    INSERT INTO auth.users(id) VALUES ('${ids.owner}');
    INSERT INTO user_profiles(id, full_name, role) VALUES ('${ids.owner}', 'Test User', 'owner');
    INSERT INTO asp_schools(id, name) VALUES ('${ids.school}', 'S1');
    SELECT set_config('request.jwt.claim.sub', '${ids.owner}', false);`);
  const years = await texts('SELECT id AS text FROM asp_school_years ORDER BY starts_on');
  [thisYear, nextYear] = years as [string, string];
});
afterEach(() => db.close());

describe('offering a place', () => {
  it('gives the last seat to one family only', async () => {
    const [one, two] = [await add('One', nextYear), await add('Two', nextYear)];
    const seen = await stamp(nextYear);
    expect(await offer(one, '{Mon}', seen)).toBe(true);
    // Worked out before the first offer was saved.
    expect(await offer(two, '{Mon}', seen)).toBe(false);
    expect(await offer(two, '{Mon,Tue}', await stamp(nextYear))).toBe(true);
    // Every day asked for is no list of days.
    expect(await list(nextYear)).toEqual(['One offered {Mon}', 'Two offered']);
    expect(await offer(two, '{Mon}', await stamp(nextYear))).toBe(false);
  });

  it('refuses days nobody asked for, and moves up the families held below', async () => {
    const one = await add('One', thisYear);
    await add('Two', thisYear, { place: 3 });
    await add('Three', nextYear, { place: 3 });
    await expect(offer(one, '{Fri}', await stamp(thisYear))).rejects.toThrow('asked for');
    expect(await offer(one, '{Mon}', await stamp(thisYear), 1)).toBe(true);
    expect(await list(thisYear)).toEqual(['One offered {Mon}', 'Two waiting 2']);
    // The other year's list has its own places.
    expect(await list(nextYear)).toEqual(['Three waiting 3']);
  });

  it("moves a family within its own year's list", async () => {
    const one = await add('One', nextYear);
    await add('Now', thisYear, { place: 1 });
    const move = `SELECT asp_move_on_waitlist('${one}', 1, 1, '{"${one}": null}') AS ok`;
    expect((await queryOne<{ ok: boolean }>(db, move)).ok).toBe(true);
    expect(await list(thisYear)).toEqual(['Now waiting 1']);
  });
});

describe("accepting an enrolled child's request", () => {
  it('needs the seats to be as they were, and keeps the place of days still waiting', async () => {
    await db.exec(`
      INSERT INTO asp_students(id, name, school_id) VALUES ('${ids.student}', 'Ann', '${ids.school}');
      INSERT INTO asp_enrollments(student_id, start_date, end_date, contract_days, status)
        VALUES ('${ids.student}', asp_today() - 100, NULL, '{Mon}', 'active');`);
    const request = await add('Ann', thisYear, { days: '{Tue,Wed}' });
    await db.exec(`UPDATE asp_waitlist SET student_id = '${ids.student}',
      wanted_days = '{Mon,Tue,Wed}' WHERE id = '${request}'`);
    const accept = async (days: string, seen: string) =>
      (
        await queryOne<{ ok: boolean }>(
          db,
          `SELECT asp_accept_place('${request}', '${days}', NULL, '${seen}', 1) AS ok`
        )
      ).ok;
    const seen = await stamp(thisYear);
    await db.exec(`INSERT INTO asp_vehicles(name, total_seats, kids_seats, booster_seats)
      VALUES ('Van', 5, 4, 1)`);
    expect(await accept('{Tue}', seen)).toBe(false);
    expect(await accept('{Tue}', await stamp(thisYear))).toBe(true);
    expect(await list(thisYear)).toEqual(['Ann waiting']);
    expect(await accept('{Wed}', await stamp(thisYear))).toBe(true);
    expect(await list(thisYear)).toEqual(['Ann enrolled']);
    expect(
      await texts(
        'SELECT contract_days::text AS text FROM asp_enrollments ORDER BY start_date DESC'
      )
    ).toContain('{Mon,Tue,Wed}');
  });
});

describe('when a year ends', () => {
  it('moves who is still waiting on to the next list, unless they are on it already', async () => {
    const twin = '90000000-0000-4000-8000-000000000001';
    await add('Alone', thisYear, { place: 2 });
    const offered = await add('Offered', thisYear);
    await offer(offered, '{Mon}', await stamp(thisYear));
    for (const year of [thisYear, nextYear]) {
      const id = await add('Both', year);
      await db.query(`UPDATE asp_waitlist SET request_id = '${twin}' WHERE id = '${id}'`);
    }
    await db.exec('SELECT asp_refresh_statuses()');
    expect(await list(nextYear)).toEqual(['Both waiting']);

    await db.exec(`UPDATE asp_school_years SET ends_on = asp_today() - 1 WHERE id = '${thisYear}'`);
    await db.exec('SELECT asp_refresh_statuses()');
    await db.exec('SELECT asp_refresh_statuses()');
    expect(await list(nextYear)).toEqual([
      'Alone waiting carried',
      'Both waiting',
      'Offered waiting carried',
    ]);
    expect(await list(thisYear)).toEqual(['Both declined']);
  });
});
