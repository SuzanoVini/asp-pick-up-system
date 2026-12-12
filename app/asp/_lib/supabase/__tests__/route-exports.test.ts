import type { PGlite } from '@electric-sql/pglite';
import { createPlan, kid, seat, seed, trip, WEEK_1 } from './helpers/routeBoard';
import { ids, queryOne } from './helpers/testDatabase';

jest.setTimeout(60_000);

const EMPTY = {
  driver: null,
  helper: null,
  vehicle: ids.vehicle,
  label: null,
  notes: null,
  seats: [] as string[],
};

async function save(
  db: PGlite,
  route: string,
  print: string,
  options: { reason?: string; checked?: object } = {}
) {
  const sql = `SELECT version, override_reason
    FROM public.asp_save_export($1, $2, 'route.pdf', '{"title": "x"}', $3, $4)`;
  const args = [route, print, options.reason ?? null, JSON.stringify(options.checked ?? EMPTY)];
  const { rows } = await db.query<{ version: number; override_reason: string | null }>(sql, args);
  return rows[0];
}

async function count(db: PGlite, sql: string) {
  return (await queryOne<{ count: number }>(db, `SELECT COUNT(*)::int AS count ${sql}`)).count;
}

describe('saving exports', () => {
  let db: PGlite;
  let route: string;
  beforeEach(async () => {
    db = await seed();
    await createPlan(db, WEEK_1);
    route = await trip(db, WEEK_1);
  });
  afterEach(() => db.close());

  it('keeps one version per content, and the reason for an override', async () => {
    expect(await save(db, route, 'a')).toEqual({ version: 1, override_reason: null });
    expect(await save(db, route, 'a')).toEqual({ version: 1, override_reason: null });
    expect(await save(db, route, 'b', { reason: ' No helper today ' })).toEqual({
      version: 2,
      override_reason: 'No helper today',
    });
    expect(await count(db, "FROM asp_route_exports WHERE (document->>'version')::int = 2")).toBe(1);
    expect(
      await count(db, `FROM asp_routes WHERE id = '${route}' AND exported_at IS NOT NULL`)
    ).toBe(1);
  });

  it('records an override even when the PDF has not changed', async () => {
    await save(db, route, 'a');
    await save(db, route, 'a', { reason: 'Parent collecting today' });
    const audited =
      "FROM asp_audit_events WHERE changes->>'override_reason' = 'Parent collecting today'";
    expect(await count(db, audited)).toBe(1);
  });

  it('refuses a trip that changed after it was checked', async () => {
    await seat(db, route, 1, 2);
    await expect(save(db, route, 'a')).rejects.toThrow('changed while it was being exported');
    const checked = { ...EMPTY, seats: [`${kid(1)}:2:::15:00:00:false:Kid 1:School One::`] };
    expect(await save(db, route, 'a', { checked })).toMatchObject({ version: 1 });
  });
});

describe('trip notes', () => {
  it('keep one short paragraph', async () => {
    const db = await seed();
    await createPlan(db, WEEK_1);
    const route = await trip(db, WEEK_1);
    await db.query('SELECT public.asp_set_trip_notes($1, $2)', [
      route,
      `a\n\nb  ${'c'.repeat(400)}`,
    ]);
    const saved = await queryOne<{ notes: string }>(
      db,
      `SELECT trip_notes AS notes FROM asp_routes WHERE id = '${route}'`
    );
    expect(saved.notes.startsWith('a b c')).toBe(true);
    expect(saved.notes).toHaveLength(300);
    await db.close();
  });
});
