import type { PGlite } from '@electric-sql/pglite';
import { actAs, createTestDatabase, ids, queryOne } from './helpers/testDatabase';

jest.setTimeout(60_000);

const student = { name: 'Student New', school_id: ids.school, date_of_birth: '2019-03-01' };
const enrollment = {
  start_date: '2099-01-05',
  contract_days: ['Mon', 'Wed'],
  drop_off_days: ['Wed'],
};
const guardians = [
  { name: 'Parent One', phone: '555-0100' },
  { name: ' ' },
  { name: 'Parent Two' },
];

async function add(db: PGlite, schedule: object = enrollment) {
  const sql = 'SELECT public.asp_add_child($1, $2, $3) AS id';
  const args = [student, schedule, guardians].map((value) => JSON.stringify(value));
  return (await db.query<{ id: string }>(sql, args)).rows[0]?.id;
}

describe('adding a child', () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await createTestDatabase();
    await db.exec(`
      INSERT INTO auth.users(id) VALUES ('${ids.owner}');
      INSERT INTO user_profiles(id, full_name, role) VALUES ('${ids.owner}', 'Test User', 'owner');
      INSERT INTO asp_schools(id, name) VALUES ('${ids.school}', 'School One');
    `);
    await actAs(db, ids.owner);
  });
  afterEach(() => db.close());

  it('saves the child, schedule and parents together, active', async () => {
    const id = await add(db);
    const saved = await queryOne(
      db,
      `SELECT student.status, enrollment.status AS schedule, enrollment.drop_off_days,
        (SELECT string_agg(name || ':' || is_primary, ', ' ORDER BY name)
          FROM asp_guardians WHERE student_id = student.id) AS parents
      FROM asp_students student JOIN asp_enrollments enrollment ON enrollment.student_id = student.id
      WHERE student.id = '${id}'`
    );
    expect(saved).toEqual({
      status: 'active',
      schedule: 'active',
      drop_off_days: ['Wed'],
      parents: 'Parent One:true, Parent Two:false',
    });
  });

  it('saves nothing when the schedule is invalid', async () => {
    await expect(add(db, { ...enrollment, contract_days: [] })).rejects.toThrow();
    const count = await queryOne<{ count: number }>(
      db,
      'SELECT COUNT(*)::int AS count FROM asp_students'
    );
    expect(count.count).toBe(0);
  });

  it('gives a returning child a new enrollment, not a second record', async () => {
    const first = await add(db);
    await db.exec(`UPDATE asp_enrollments SET end_date = '2099-02-01'`);
    expect(await add(db, { ...enrollment, start_date: '2099-03-02' })).toBe(first);
    const counts = await queryOne(
      db,
      `SELECT (SELECT count(*)::int FROM asp_students) AS children,
        (SELECT count(*)::int FROM asp_enrollments) AS enrollments,
        (SELECT count(*)::int FROM asp_guardians) AS parents`
    );
    expect(counts).toEqual({ children: 1, enrollments: 2, parents: 2 });
  });
});
