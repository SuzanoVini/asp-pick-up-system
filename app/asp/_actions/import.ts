'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { parseTable, sameName } from '@/asp/_lib/import/parse';
import { planRuleImport, type RuleImport } from '@/asp/_lib/import/rules';
import { planStudentImport, type StudentImport } from '@/asp/_lib/import/students';
import { recalculatePlans } from '@/asp/_lib/routes/open-plan';
import { getAuthorizedUser, requireOwner } from '@/asp/_lib/security/authorization';
import { createCalendarRules } from '@/asp/_lib/supabase/calendar-rules';
import type { Db } from '@/asp/_lib/supabase/db';
import { createSchool, getSchoolNames } from '@/asp/_lib/supabase/schools';
import { createClient } from '@/asp/_lib/supabase/server';
import { getSystemSettings } from '@/asp/_lib/supabase/settings';
import { addChild, getStudentNames } from '@/asp/_lib/supabase/students';
import { todayInTimeZone } from '@/asp/_lib/utils/dates';

const importSchema = z.object({
  kind: z.enum(['students', 'rules']),
  text: z.string().max(500_000),
});
type ImportRequest = z.infer<typeof importSchema>;

export type ImportPlan = ({ kind: 'students' } & StudentImport) | ({ kind: 'rules' } & RuleImport);

/** Real families' data goes in only when the owner turns this on, for the move to the gym's database. */
function isImportOn() {
  return process.env.SHEET_IMPORT === 'on';
}

async function ownerClient() {
  if (!isImportOn()) {
    throw new Error('Importing is turned off');
  }
  const supabase = await createClient();
  requireOwner(await getAuthorizedUser(supabase));
  return supabase;
}

async function plan(supabase: Db, request: ImportRequest): Promise<ImportPlan> {
  const { kind, text } = importSchema.parse(request);
  const [students, schools] = await Promise.all([
    getStudentNames(supabase),
    getSchoolNames(supabase),
  ]);
  const rows = parseTable(text);
  if (kind === 'rules') {
    return { kind, ...planRuleImport(rows, { students, schools }) };
  }
  const names = {
    students: students.map(({ name }) => name),
    schools: schools.map(({ name }) => name),
  };
  return { kind, ...planStudentImport(rows, names) };
}

/** What an import would do. Nothing is saved. */
export async function checkImport(request: ImportRequest) {
  return plan(await ownerClient(), request);
}

async function importStudents(supabase: Db, students: StudentImport) {
  const schools = await getSchoolNames(supabase);
  // Matched as the import's plan matches them, so extra spaces never lose a child's school.
  const ids = new Map(schools.map((school) => [sameName(school.name), school.id]));
  for (const school of students.newSchools) {
    const created = await createSchool(supabase, {
      name: school.name,
      address: school.address || null,
    });
    ids.set(sameName(school.name), created.id);
  }
  const settings = await getSystemSettings(supabase);
  // From the program's start, so earlier days of this year match the sheet too.
  const start = settings.programStart || todayInTimeZone(settings.timezone);
  // Every child needs a school: check them all before saving any.
  const missing = students.children.filter((child) => !ids.has(sameName(child.schoolName)));
  if (missing.length > 0) {
    throw new Error(`No school found for ${missing.map((child) => child.name).join(', ')}`);
  }
  for (const child of students.children) {
    await addChild(supabase, {
      student: {
        ...child.student,
        name: child.name,
        school_id: ids.get(sameName(child.schoolName)) ?? '',
      },
      enrollment: {
        // The first pickup day stays on the child, where it already keeps earlier days off.
        start_date: start,
        end_date: settings.programEnd || null,
        contract_days: child.contractDays,
        drop_off_days: child.dropOffDays,
      },
      parents: child.parents,
    });
  }
  return students.children.length;
}

/**
 * Imports what the check showed, worked out again from the same text. A child already in the app is
 * skipped, so running it twice after a failure is safe.
 */
export async function runImport(request: ImportRequest) {
  const supabase = await ownerClient();
  const checked = await plan(supabase, request);
  try {
    const imported =
      checked.kind === 'rules'
        ? await createCalendarRules(supabase, checked.rules)
        : await importStudents(supabase, checked);
    await recalculatePlans(supabase);
    revalidatePath('/asp', 'layout');
    return { imported };
  } catch {
    return { error: 'The import stopped part way. Check the lists, then run it again.' };
  }
}
