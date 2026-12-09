import type { PGlite } from '@electric-sql/pglite';
import { createPlan, seed, trip, WEEK_1 } from './helpers/routeBoard';
import { queryOne } from './helpers/testDatabase';

jest.setTimeout(60_000);

async function save(db: PGlite, route: string, print: string, reason: string | null = null) {
  const sql = `SELECT version, override_reason FROM public.asp_save_export($1, $2, 'route.pdf', '{"title": "x"}', $3)`;
  return (
    await db.query<{ version: number; override_reason: string | null }>(sql, [route, print, reason])
  ).rows[0];
}

describe('saving exports', () => {
  it('keeps one version per content, and the reason for an override', async () => {
    const db = await seed();
    await createPlan(db, WEEK_1);
    const route = await trip(db, WEEK_1);

    expect(await save(db, route, 'a')).toEqual({ version: 1, override_reason: null });
    expect(await save(db, route, 'a')).toEqual({ version: 1, override_reason: null });
    expect(await save(db, route, 'b', ' No helper today ')).toEqual({
      version: 2,
      override_reason: 'No helper today',
    });
    const saved = await queryOne<{ version: number }>(
      db,
      "SELECT (document->>'version')::int AS version FROM asp_route_exports WHERE version = 2"
    );
    expect(saved.version).toBe(2);
    const exported = await queryOne<{ exported: boolean }>(
      db,
      `SELECT exported_at IS NOT NULL AS exported FROM asp_routes WHERE id = '${route}'`
    );
    expect(exported.exported).toBe(true);
    await db.close();
  });
});
