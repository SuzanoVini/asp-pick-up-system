import type { PGlite } from '@electric-sql/pglite';
import { actAs, createTestDatabase, ids, queryOne } from './helpers/testDatabase';

jest.setTimeout(60_000);

const id = (n: number) => `60000000-0000-4000-8000-00000000000${n}`;

describe('waitlist positions and the Google Maps allowance', () => {
  let db: PGlite;
  const held = async () => {
    const { rows } = await db.query<{ name: string; at: number }>(
      `SELECT child_name AS name, manual_position AS at FROM asp_waitlist
       WHERE manual_position IS NOT NULL ORDER BY manual_position`
    );
    return Object.fromEntries(rows.map((row) => [row.name, row.at]));
  };
  const seen = async () =>
    (
      await queryOne<{ list: object }>(
        db,
        "SELECT jsonb_object_agg(id, manual_position) AS list FROM asp_waitlist WHERE status = 'waiting'"
      )
    ).list;
  const move = async (n: number, from: number, to: number, list?: object) => {
    const sql = 'SELECT public.asp_move_on_waitlist($1, $2, $3, $4) AS ok';
    const args = [id(n), from, to, JSON.stringify(list ?? (await seen()))];
    return (await db.query<{ ok: boolean }>(sql, args)).rows[0]?.ok;
  };
  const take = async (service = 'routes') =>
    (await queryOne<{ ok: boolean }>(db, `SELECT public.asp_take_map_call('${service}') AS ok`)).ok;

  beforeEach(async () => {
    db = await createTestDatabase();
    await db.exec(`
      INSERT INTO auth.users(id) VALUES ('${ids.owner}');
      INSERT INTO user_profiles(id, full_name, role) VALUES ('${ids.owner}', 'Test User', 'owner');
      INSERT INTO asp_waitlist(id, child_name, status, manual_position) VALUES
        ('${id(1)}', 'Kid 1', 'waiting', NULL), ('${id(2)}', 'Kid 2', 'waiting', 2),
        ('${id(3)}', 'Kid 3', 'waiting', 3), ('${id(4)}', 'Kid 4', 'offered', NULL);
    `);
    await actAs(db, ids.owner);
  });
  afterEach(() => db.close());

  it('shifts the families held by hand around a move, as in any list', async () => {
    // From 4 to 2: those at 2 and 3 make room.
    expect(await move(1, 4, 2)).toBe(true);
    expect(await held()).toEqual({ 'Kid 1': 2, 'Kid 2': 3, 'Kid 3': 4 });
    // From 2 to the end: they close up again.
    await move(1, 2, 4);
    expect(await held()).toEqual({ 'Kid 2': 2, 'Kid 3': 3, 'Kid 1': 4 });
    // Offered, so no longer in line.
    expect(await move(4, 1, 1)).toBe(false);
  });

  it('refuses a move worked out from a list that has changed since', async () => {
    const before = await seen();
    expect(await move(1, 4, 2, before)).toBe(true);
    expect(await move(3, 3, 1, before)).toBe(false);
    expect(await held()).toEqual({ 'Kid 1': 2, 'Kid 2': 3, 'Kid 3': 4 });
  });

  it('moves held families up when one above them leaves the list', async () => {
    await db.exec(`UPDATE asp_waitlist SET manual_position = 1 WHERE id = '${id(1)}';
      UPDATE asp_waitlist SET status = 'offered' WHERE id = '${id(1)}';`);
    expect(await held()).toEqual({ 'Kid 2': 1, 'Kid 3': 2 });
    await db.exec(`DELETE FROM asp_waitlist WHERE id = '${id(2)}'`);
    expect(await held()).toEqual({ 'Kid 3': 1 });
  });

  it('stops at the daily limit, never above 100, each service on its own', async () => {
    await db.exec(`INSERT INTO asp_settings(key, value) VALUES ('map_daily_limit', '2')`);
    expect([await take(), await take(), await take()]).toEqual([true, true, false]);
    expect(await take('geocoding')).toBe(true);
    await db.exec(`UPDATE asp_settings SET value = '5000' WHERE key = 'map_daily_limit';
      RESET ROLE; UPDATE asp_map_calls SET calls = 99 WHERE service = 'routes';`);
    await actAs(db, ids.owner);
    expect([await take(), await take()]).toEqual([true, false]);
    await db.exec(`UPDATE asp_settings SET value = '0' WHERE key = 'map_daily_limit'`);
    expect(await take('geocoding')).toBe(false);
  });

  it('lets nobody write the counter directly', async () => {
    await expect(db.exec('UPDATE asp_map_calls SET calls = 0')).rejects.toThrow(
      'permission denied'
    );
  });
});
