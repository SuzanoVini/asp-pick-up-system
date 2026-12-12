import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// The stub stands in for the gym app's objects. When the gym repo sits beside this one, check the
// stub's owner check still matches the gym's, so tests here mean the same thing there.
const gymMigrations = join(process.cwd(), '..', 'gb-kitsilano-gym', 'supabase', 'migrations');
const stub = readFileSync(
  join(process.cwd(), 'supabase', 'migrations', '20260101000000_host_gym_stub.sql'),
  'utf8'
);

const squash = (sql: string) => sql.replace(/\s+/g, ' ').toLowerCase();
const isOwnerBody = (sql: string) => squash(sql).match(/select exists \(.*?\)/)?.[0];

(existsSync(gymMigrations) ? it : it.skip)('matches the gym app’s is_owner()', () => {
  const gym = readdirSync(gymMigrations)
    .filter((name) => name.endsWith('.sql'))
    .map((name) => readFileSync(join(gymMigrations, name), 'utf8'))
    .find((sql) => /create or replace function is_owner\(\)/i.test(sql));
  expect(gym).toBeDefined();
  expect(isOwnerBody(stub)).toBe(isOwnerBody(gym ?? ''));
});
