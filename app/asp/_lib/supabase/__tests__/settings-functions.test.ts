import type { PGlite } from '@electric-sql/pglite';
import { actAs, createTestDatabase, ids, queryOne } from './helpers/testDatabase';

jest.setTimeout(30_000);

async function values(db: PGlite) {
  const { rows } = await db.query<{ key: string; value: unknown }>(
    'SELECT key, value FROM asp_settings'
  );
  return Object.fromEntries(rows.map((row) => [row.key, row.value]));
}

async function auditCount(db: PGlite) {
  const sql = "SELECT COUNT(*)::integer AS n FROM asp_audit_events WHERE entity_type = 'setting'";
  return (await queryOne<{ n: number }>(db, sql)).n;
}

describe('settings', () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await createTestDatabase();
    await db.exec(`
      INSERT INTO auth.users(id) VALUES ('${ids.owner}');
      INSERT INTO user_profiles(id, full_name, role) VALUES ('${ids.owner}', 'Test User', 'owner');
    `);
    await actAs(db, ids.owner);
  });
  afterEach(() => db.close());

  it('reads back exactly what was saved', async () => {
    const saved = { default_dismissal_time: '15:10', booster_age: 10 };
    await db.query('SELECT public.asp_save_settings($1)', [JSON.stringify(saved)]);
    expect(await values(db)).toMatchObject(saved);
  });

  it('logs a change once, and an unchanged save not at all', async () => {
    const saved = JSON.stringify({ booster_age: 10 });
    await db.query('SELECT public.asp_save_settings($1)', [saved]);
    await db.query('SELECT public.asp_save_settings($1)', [saved]);
    expect(await auditCount(db)).toBe(1);
  });

  it('resets to the default by removing the saved value, and logs it', async () => {
    await db.query("SELECT public.asp_reset_setting('default_dismissal_time')");
    expect(await values(db)).not.toHaveProperty('default_dismissal_time');
    expect(await auditCount(db)).toBe(1);
  });
});
