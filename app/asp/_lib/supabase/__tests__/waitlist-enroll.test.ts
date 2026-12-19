import type { PGlite } from '@electric-sql/pglite';
import { actAs, createTestDatabase, ids, queryOne } from './helpers/testDatabase';

jest.setTimeout(60_000);

const entryId = '60000000-0000-4000-8000-000000000001';
const enrollment = { start_date: '2099-01-05', contract_days: ['Mon', 'Wed'], drop_off_days: [] };

async function enroll(db: PGlite, student: object = { name: 'Kid New' }) {
  const sql = 'SELECT public.asp_enroll_from_waitlist($1, $2, $3, $4) AS id';
  const args = [
    entryId,
    ...[student, enrollment, [{ name: 'Parent One' }]].map((v) => JSON.stringify(v)),
  ];
  return (await db.query<{ id: string }>(sql, args)).rows[0]?.id;
}

const entry = (db: PGlite) =>
  queryOne<{ status: string; school_id: string | null; school_name: string | null }>(
    db,
    `SELECT status, school_id, school_name FROM asp_waitlist WHERE id = '${entryId}'`
  );

describe('enrolling from the waitlist', () => {
  let db: PGlite;
  const setUp = async (status: string, school: string) => {
    await db.exec(`
      RESET ROLE;
      INSERT INTO asp_waitlist(id, child_name, status, school_name)
      VALUES ('${entryId}', 'Kid New', '${status}', ${school});
    `);
    await actAs(db, ids.owner);
  };
  beforeEach(async () => {
    db = await createTestDatabase();
    await db.exec(`
      INSERT INTO auth.users(id) VALUES ('${ids.owner}'), ('${ids.staffUser}');
      INSERT INTO user_profiles(id, full_name, role)
        VALUES ('${ids.owner}', 'Test User', 'owner'), ('${ids.staffUser}', 'Test User', 'staff');
      INSERT INTO asp_schools(id, name, status) VALUES ('${ids.school}', 'School One', 'inactive');
    `);
  });
  afterEach(() => db.close());

  it('adds a typed new school once, then the child, and marks the entry enrolled', async () => {
    await setUp('offered', `'School Two'`);
    const child = await enroll(db);
    const saved = await queryOne<{ school: string; guardians: number }>(
      db,
      `SELECT school.name AS school,
         (SELECT COUNT(*)::int FROM asp_guardians WHERE student_id = student.id) AS guardians
       FROM asp_students student JOIN asp_schools school ON school.id = student.school_id
       WHERE student.id = '${child}'`
    );
    expect(saved).toEqual({ school: 'School Two', guardians: 1 });
    expect(await entry(db)).toMatchObject({ status: 'enrolled', school_name: null });
    // Enrolled is final: a second try (a stale form, a retry) adds nobody.
    await expect(enroll(db)).rejects.toThrow('no longer waiting');
  });

  it('reuses a switched-off school with the same name and switches it back on', async () => {
    await setUp('waiting', `'  school one '`);
    await enroll(db);
    const school = await queryOne<{ status: string; count: number }>(
      db,
      `SELECT MIN(status) AS status, COUNT(*)::int AS count FROM asp_schools`
    );
    expect(school).toEqual({ status: 'active', count: 1 });
    expect(await entry(db)).toMatchObject({ school_id: ids.school });
  });

  it('uses the school the owner picked over the typed one', async () => {
    await setUp('waiting', `'School Typed'`);
    await enroll(db, { name: 'Kid New', school_id: ids.school });
    expect(await entry(db)).toEqual({
      status: 'enrolled',
      school_id: ids.school,
      school_name: null,
    });
    const typed = await queryOne<{ count: number }>(
      db,
      `SELECT COUNT(*)::int AS count FROM asp_schools WHERE name = 'School Typed'`
    );
    expect(typed.count).toBe(0);
  });

  it('refuses declined entries, entries with no school, and anyone but an owner', async () => {
    await setUp('declined', `'School Two'`);
    await expect(enroll(db)).rejects.toThrow('no longer waiting');
    await db.exec(`RESET ROLE; UPDATE asp_waitlist SET status = 'waiting', school_name = NULL;`);
    await actAs(db, ids.owner);
    await expect(enroll(db)).rejects.toThrow('Choose a school');
    await actAs(db, ids.staffUser);
    await expect(enroll(db)).rejects.toThrow();
    await db.exec('RESET ROLE');
    const count = await queryOne<{ count: number }>(
      db,
      'SELECT COUNT(*)::int AS count FROM asp_students'
    );
    expect(count.count).toBe(0);
  });

  it("lets an owner read the gym's members for the waitlist tag", async () => {
    await db.exec(`INSERT INTO members(name, status) VALUES ('Kid New', 'Active');`);
    await actAs(db, ids.owner);
    const members = await queryOne<{ count: number }>(
      db,
      'SELECT COUNT(*)::int AS count FROM members'
    );
    expect(members.count).toBe(1);
    await actAs(db, ids.staffUser);
    const hidden = await queryOne<{ count: number }>(
      db,
      'SELECT COUNT(*)::int AS count FROM members'
    );
    expect(hidden.count).toBe(0);
  });
});
