"""One-off: turn a `supabase db dump --schema public` of the standalone pick-up database into
the gym-compatible ASP baseline migration. Kept for the record of how the baseline was made.

usage: python scripts/make-asp-baseline.py <dump.sql> <out.sql> <repo-root>
"""
import pathlib
import re
import sys

dump, out, root = sys.argv[1], pathlib.Path(sys.argv[2]), pathlib.Path(sys.argv[3])
text = pathlib.Path(dump).read_text(encoding='utf-8')

# Split into statements: a statement ends with ';' at line end, outside a $$ body.
stmts, cur, in_body = [], [], False
for line in text.splitlines():
    cur.append(line)
    if line.count('$$') % 2 == 1:
        in_body = not in_body
    if not in_body and line.rstrip().endswith(';'):
        stmts.append('\n'.join(cur).strip())
        cur = []
stmts = [s for s in stmts if s and not s.startswith('--')]

fn_name = re.compile(r'"public"\."([a-z0-9_]+)"\(')
defined = {m.group(1) for s in stmts if s.startswith('CREATE OR REPLACE FUNCTION') for m in [fn_name.search(s)]}
generic = sorted(n for n in defined if not n.startswith('asp_'))
REPLACED = {'auth_role', 'set_updated_at'}  # the gym's is_owner() and set_updated_at() take over


def about(stmt, name):
    """Is this statement the function's own definition, owner, comment or grant?"""
    return re.match(r'(CREATE OR REPLACE FUNCTION|ALTER FUNCTION|COMMENT ON FUNCTION|GRANT ALL ON FUNCTION|REVOKE ALL ON FUNCTION) "public"\."' + name + r'"\(', stmt)


# Who still calls each generic function: the app, the tests, or another statement.
code = '\n'.join(p.read_text(encoding='utf-8') for p in (root / 'app').rglob('*.ts'))
dead = set()
changed = True
while changed:
    changed = False
    for name in generic:
        if name in dead or name in REPLACED:
            continue
        pat = re.compile(r'\b' + name + r'\b')
        used_by_sql = any(pat.search(s) and not about(s, name) and not any(about(s, d) for d in dead) for s in stmts)
        if not used_by_sql and not re.search(r'\b(asp_)?' + name + r'\b', code):
            dead.add(name)
            changed = True

keep = []
for s in stmts:
    if re.match(r'(SET |SELECT pg_catalog\.set_config|CREATE SCHEMA|ALTER SCHEMA|COMMENT ON SCHEMA|GRANT USAGE ON SCHEMA|ALTER DEFAULT PRIVILEGES)', s):
        continue
    if '"public"."user_profiles"' in s:
        continue
    if any(about(s, n) for n in dead | REPLACED):
        continue
    if re.search(r' TO "anon";$', s):  # the pick-up data is never for signed-out visitors
        continue
    keep.append(s)
# Supabase's default privileges hand every new function to signed-in users; pg_dump only lists
# the grants that differ from a bare Postgres. So revoke everything after creating, then grant
# back exactly what the live database had.
fn_grants = [s for s in keep if re.match(r'GRANT ALL ON FUNCTION .* TO "authenticated";$', s)]
keep = [s for s in keep if s not in fn_grants]
body = '\n\n'.join(keep)

body = body.replace('''"public"."auth_role"() = 'owner'::"text"''', '"public"."is_owner"()')
body = body.replace("auth.uid() IS NULL OR public.auth_role() IS DISTINCT FROM 'owner'", 'NOT public.is_owner()')
renames = [n for n in generic if n not in dead | REPLACED]
for name in renames:
    body = re.sub(r'\b' + name + r'\b', 'asp_' + name, body)
    fn_grants = [re.sub(r'\b' + name + r'\b', 'asp_' + name, g) for g in fn_grants]
assert 'auth_role' not in body, 'auth_role still referenced'
assert 'user_profiles' not in body or '"public"."user_profiles"' not in body

header = f'''-- The pick-up (ASP) schema as one migration, made from the standalone app's live schema
-- after migrations 00001-00042 (scripts/make-asp-baseline.py). It runs on top of the gym's
-- schema: user_profiles, is_owner(), set_updated_at(), members and staff_members come from
-- there (supabase/migrations/20260101000000_host_gym_stub.sql stands in for them in this repo).
-- Every function is prefixed asp_; functions nothing called any more were left out:
-- {", ".join(sorted(dead)) or "none"}.

SET check_function_bodies = false;

-- The enrollment overlap rule (an EXCLUDE constraint on uuid) needs it.
CREATE EXTENSION IF NOT EXISTS btree_gist;

'''
footer = '''

-- Default settings (from the old 00016); the app reads these keys.
INSERT INTO "public"."asp_settings" ("key", "value") VALUES
  ('app_name', '"ASP Manager"'),
  ('default_dismissal_time', '"15:00"'),
  ('default_early_dismissal_time', '"14:00"'),
  ('timezone', '"America/Vancouver"'),
  ('route_origin_address', 'null'),
  ('route_origin_lat', 'null'),
  ('route_origin_lng', 'null')
ON CONFLICT ("key") DO NOTHING;

-- Each child is a gym member and each pick-up staff member can be a payroll staff member.
ALTER TABLE ONLY "public"."asp_students"
    ADD CONSTRAINT "asp_students_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."asp_staff"
    ADD CONSTRAINT "asp_staff_staff_member_id_fkey" FOREIGN KEY ("staff_member_id") REFERENCES "public"."staff_members"("id") ON DELETE SET NULL;

-- Supabase grants new objects to signed-out visitors by default; take that back.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public' AND c.relname LIKE 'asp\\_%' AND c.relkind IN ('r', 'v', 'm', 'p', 'S') LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', r.relname);
  END LOOP;
  FOR r IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'public' AND p.proname LIKE 'asp\\_%' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
  END LOOP;
END
$$;

-- The functions the app calls as the signed-in owner (each checks for an owner itself).
''' + '\n'.join(fn_grants) + '''

RESET check_function_bodies;
'''
out.write_text(header + body + footer, encoding='utf-8', newline='\n')
print('renamed:', ' '.join(renames))
print('dropped:', ' '.join(sorted(dead)))
