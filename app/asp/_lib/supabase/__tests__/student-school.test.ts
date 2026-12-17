import { createTestDatabase, expectSqlFailure, ids } from './helpers/testDatabase';

jest.setTimeout(30_000);

describe('a child', () => {
  it('always has a school', async () => {
    const db = await createTestDatabase();
    await expectSqlFailure(
      db,
      "INSERT INTO asp_students(name) VALUES ('Kid Without School')",
      'school_id'
    );
    await db.exec(`INSERT INTO asp_schools(id, name) VALUES ('${ids.school}', 'School One');
      INSERT INTO asp_students(id, name, school_id) VALUES ('${ids.student}', 'Kid One', '${ids.school}')`);
    await expectSqlFailure(
      db,
      `UPDATE asp_students SET school_id = NULL WHERE id = '${ids.student}'`,
      'school_id'
    );
  });
});
