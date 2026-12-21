import type { PGlite } from '@electric-sql/pglite';
import { actAs, createTestDatabase, ids, queryOne } from './helpers/testDatabase';

jest.setTimeout(60_000);

const entryId = '60000000-0000-4000-8000-000000000001';
const otherId = '60000000-0000-4000-8000-000000000002';
const prospectId = '70000000-0000-4000-8000-000000000001';
const enrollment = { start_date: '2099-01-05', contract_days: ['Mon', 'Wed'], drop_off_days: [] };

const asOpened = { school_id: null, prospect_id: prospectId, school_name: null };

async function enroll(
  db: PGlite,
  student: object = { name: 'Kid New' },
  opened: object = asOpened,
  id = entryId
) {
  const sql = 'SELECT public.asp_enroll_from_waitlist($1, $2, $3, $4, $5) AS id';
  const args = [
    id,
    ...[student, enrollment, [{ name: 'Parent One' }], opened].map((v) => JSON.stringify(v)),
  ];
  return (await db.query<{ id: string }>(sql, args)).rows[0]?.id;
}

const row = (db: PGlite, id: string) =>
  queryOne<{ status: string; school_id: string | null; prospect_id: string | null }>(
    db,
    `SELECT status, school_id, prospect_id FROM asp_waitlist WHERE id = '${id}'`
  );
const count = async (db: PGlite, sql: string) =>
  (await queryOne<{ count: number }>(db, `SELECT COUNT(*)::int AS count FROM ${sql}`)).count;

describe('enrolling from the waitlist', () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await createTestDatabase();
    await db.exec(`
      INSERT INTO auth.users(id) VALUES ('${ids.owner}'), ('${ids.staffUser}');
      INSERT INTO user_profiles(id, full_name, role)
        VALUES ('${ids.owner}', 'Test User', 'owner'), ('${ids.staffUser}', 'Test User', 'staff');
      INSERT INTO asp_schools(id, name, status) VALUES ('${ids.school}', 'School One', 'inactive');
      INSERT INTO asp_school_prospects(id, name, address, dismissal_time)
        VALUES ('${prospectId}', 'School Two', '1 Test Street', '15:05');
      INSERT INTO asp_waitlist(id, child_name, status, prospect_id) VALUES
        ('${entryId}', 'Kid New', 'offered', '${prospectId}'),
        ('${otherId}', 'Kid Other', 'waiting', '${prospectId}');
    `);
    await actAs(db, ids.owner);
  });
  afterEach(() => db.close());

  it('creates the school from the one not served yet and moves every family waiting for it', async () => {
    const child = await enroll(db);
    const school = await queryOne<{ name: string; time: string; status: string }>(
      db,
      `SELECT school.name, school.standard_dismissal_time::text AS time, school.status
       FROM asp_students student JOIN asp_schools school ON school.id = student.school_id
       WHERE student.id = '${child}'`
    );
    expect(school).toEqual({ name: 'School Two', time: '15:05:00', status: 'active' });
    expect(await row(db, entryId)).toMatchObject({ status: 'enrolled', prospect_id: null });
    expect(await row(db, otherId)).toMatchObject({ status: 'waiting', prospect_id: null });
    expect((await row(db, otherId)).school_id).toBe((await row(db, entryId)).school_id);
    // Enrolled is final: a stale form or a retry adds nobody.
    await expect(enroll(db)).rejects.toThrow('no longer waiting');
    // And nobody can be pointed at it any more.
    await expect(
      db.exec(`UPDATE asp_waitlist SET school_id = NULL, prospect_id = '${prospectId}'
               WHERE id = '${otherId}'`)
    ).rejects.toThrow('now in the list');
  });

  it('uses a school the owner picks, switching it on, and moves only that family', async () => {
    await enroll(db, { name: 'Kid New', school_id: ids.school });
    expect(await row(db, entryId)).toEqual({
      status: 'enrolled',
      school_id: ids.school,
      prospect_id: null,
    });
    expect(await row(db, otherId)).toMatchObject({ prospect_id: prospectId });
    expect(await count(db, `asp_schools WHERE id = '${ids.school}' AND status = 'active'`)).toBe(1);
  });

  it('refuses to create a school whose name is already taken', async () => {
    await db.exec(`RESET ROLE; UPDATE asp_school_prospects SET name = '  school   ONE ';`);
    await actAs(db, ids.owner);
    await expect(enroll(db)).rejects.toThrow('already exists');
  });

  it('enrolls from a form opened before another family created that same school', async () => {
    await enroll(db, { name: 'Kid Other' }, asOpened, otherId);
    // The entry was moved to the new school meanwhile; the form still names the old record.
    const child = await enroll(db);
    expect(child).toBeTruthy();
    expect(await row(db, entryId)).toMatchObject({ status: 'enrolled' });
  });

  it('refuses a form opened before the entry moved to another school', async () => {
    await db.exec(
      `RESET ROLE; UPDATE asp_waitlist SET prospect_id = NULL, school_id = '${ids.school}' WHERE id = '${entryId}';`
    );
    await actAs(db, ids.owner);
    await expect(enroll(db)).rejects.toThrow('changed');
  });

  it('refuses entries with no school, declined entries and anyone but an owner', async () => {
    await db.exec(
      `RESET ROLE; UPDATE asp_waitlist SET prospect_id = NULL, school_name = 'Typed School';`
    );
    await actAs(db, ids.owner);
    const typed = { school_id: null, prospect_id: null, school_name: 'Typed School' };
    await expect(enroll(db, { name: 'Kid New' }, typed)).rejects.toThrow('Choose a school');
    await db.exec(`RESET ROLE; UPDATE asp_waitlist SET status = 'declined';`);
    await actAs(db, ids.owner);
    await expect(enroll(db, { name: 'Kid New' }, typed)).rejects.toThrow('no longer waiting');
    await actAs(db, ids.staffUser);
    await expect(enroll(db, { name: 'Kid New' }, typed)).rejects.toThrow();
    await db.exec('RESET ROLE');
    expect(await count(db, 'asp_students')).toBe(0);
  });

  it('keeps one school per entry', async () => {
    await expect(
      db.exec(`UPDATE asp_waitlist SET school_id = '${ids.school}' WHERE id = '${otherId}'`)
    ).rejects.toThrow('asp_waitlist_one_school');
  });

  it('lets owners save the drive times they look up', async () => {
    await db.exec(`INSERT INTO asp_distance_cache(provider, origin_lat_lng, destination_lat_lng,
      travel_mode, distance_km, duration_min) VALUES ('google_maps', '1,1', '2,2', 'driving', 1.5, 4)`);
    await db.exec('UPDATE asp_distance_cache SET duration_min = 5');
    expect(await count(db, 'asp_distance_cache WHERE duration_min = 5')).toBe(1);
  });

  it("lets an owner read the gym's members for the waitlist tag", async () => {
    await db.exec(`RESET ROLE; INSERT INTO members(name, status) VALUES ('Kid New', 'Active');`);
    await actAs(db, ids.owner);
    expect(await count(db, 'members')).toBe(1);
    await actAs(db, ids.staffUser);
    expect(await count(db, 'members')).toBe(0);
  });
});
