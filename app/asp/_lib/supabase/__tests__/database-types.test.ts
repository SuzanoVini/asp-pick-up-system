import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderDatabaseTypes } from './helpers/databaseTypes';
import { createTestDatabase } from './helpers/testDatabase';

jest.setTimeout(30_000);

const path = join(process.cwd(), 'app', 'asp', '_lib', 'supabase', 'types.ts');

it('keeps the database types in step with the migrations', async () => {
  const db = await createTestDatabase();
  const types = await renderDatabaseTypes(db);
  await db.close();

  // npm sets this to the script's name.
  if (process.env.npm_lifecycle_event === 'types:gen') {
    writeFileSync(path, types);
  }
  expect(readFileSync(path, 'utf8')).toBe(types);
});
