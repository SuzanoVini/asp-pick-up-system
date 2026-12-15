import { actAs, createTestDatabase, ids, queryOne } from './helpers/testDatabase';

jest.setTimeout(30_000);

describe('marking a child absent', () => {
  it('saves the absence and hands any status set by hand on those days back, together', async () => {
    const db = await createTestDatabase();
    await db.exec(`
      INSERT INTO auth.users(id) VALUES ('${ids.owner}');
      INSERT INTO user_profiles(id, full_name, role) VALUES ('${ids.owner}', 'Test User', 'owner');
      INSERT INTO asp_schools(id, name) VALUES ('${ids.school}', 'School One');
      INSERT INTO asp_students(id, name, school_id) VALUES ('${ids.student}', 'Kid 1', '${ids.school}');
      INSERT INTO asp_daily_attendance(student_id, date, status, is_manual_override, modified_by)
        VALUES ('${ids.student}', '2099-01-05', 'E', true, 'manual'),
               ('${ids.student}', '2099-01-09', 'E', true, 'manual');
    `);
    await actAs(db, ids.owner);
    await db.query('SELECT public.asp_mark_absent($1, $2, $3)', [
      [ids.student],
      '2099-01-05',
      '2099-01-06',
    ]);
    const rule = await queryOne<{ count: number }>(
      db,
      `SELECT COUNT(*)::int AS count FROM asp_calendar_rules
       WHERE target_student_id = '${ids.student}' AND rule_type = 'Student Temporary Absence'
         AND start_date = '2099-01-05' AND end_date = '2099-01-06'`
    );
    expect(rule.count).toBe(1);
    const manual = await db.query<{ date: string; manual: boolean }>(
      `SELECT date::text AS date, is_manual_override AS manual FROM asp_daily_attendance ORDER BY date`
    );
    // Only the days inside the absence go back to automatic.
    expect(manual.rows).toEqual([
      { date: '2099-01-05', manual: false },
      { date: '2099-01-09', manual: true },
    ]);
    await expect(
      db.query('SELECT public.asp_mark_absent($1, $2, $3)', [
        [ids.student],
        '2099-01-06',
        '2099-01-05',
      ])
    ).rejects.toThrow('before the first');
  });
});
