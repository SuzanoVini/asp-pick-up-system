'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { recalculatePlans } from '@/asp/_lib/routes/open-plan';
import { isoDateSchema } from '@/asp/_lib/schemas/route-management-schemas';
import { getAuthorizedUser, requireOwner } from '@/asp/_lib/security/authorization';
import { loadYear } from '@/asp/_lib/services/school-year';
import type { Db } from '@/asp/_lib/supabase/db';
import { refusable, refusal, YEAR_IS_OVER } from '@/asp/_lib/supabase/errors';
import { getYearSchools, saveSchoolYear, saveYearSchool } from '@/asp/_lib/supabase/school-years';
import { getSchools } from '@/asp/_lib/supabase/schools';
import { createClient } from '@/asp/_lib/supabase/server';
import type { Row } from '@/asp/_lib/supabase/types';

const datesSchema = z
  .object({ starts_on: isoDateSchema, ends_on: isoDateSchema })
  .refine((dates) => dates.ends_on > dates.starts_on, {
    message: 'The last day must be after the first',
    path: ['ends_on'],
  });

const id = z.guid();

/** Saves for an owner. A refusal comes back as one sentence for the screen. */
async function save(run: (supabase: Db) => Promise<void>): Promise<{ error?: string }> {
  const supabase = await createClient();
  requireOwner(await getAuthorizedUser(supabase));
  const saved = await refusable(() => run(supabase));
  if ('error' in saved) {
    return { error: saved.error?._form?.[0] ?? 'Could not save' };
  }
  await recalculatePlans(supabase);
  revalidatePath('/asp', 'layout');
  return {};
}

/** Saves a year's first and last day as confirmed. Who starts or ends on the old ones moves along. */
export async function saveYearDatesAction(yearId: string, form: Record<string, unknown>) {
  const parsed = datesSchema.safeParse(form);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Check the dates' };
  }
  return save((supabase) =>
    saveSchoolYear(supabase, id.parse(yearId), { ...parsed.data, dates_confirmed: true })
  );
}

const blankIsNull = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? null : value), schema.nullable());
const startSchema = z.object({
  base_week: blankIsNull(isoDateSchema),
  class_start: blankIsNull(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)),
});

/** The week a year's first routes are copied from, and when its classes start. */
export async function saveYearStartAction(yearId: string, form: Record<string, unknown>) {
  const parsed = startSchema.safeParse(form);
  if (!parsed.success) {
    return { error: 'Check the date and the time' };
  }
  return save((supabase) => saveSchoolYear(supabase, id.parse(yearId), parsed.data));
}

/**
 * Changes something about a school in one year. A year that isn't started has no line for it yet:
 * it begins with the school's times, still to confirm.
 */
async function changeYearSchool(
  yearId: string,
  schoolId: string,
  values: Partial<Row<'asp_school_year_schools'>>
) {
  return save(async (supabase) => {
    const [{ years, today }, rows, schools] = await Promise.all([
      loadYear(supabase),
      getYearSchools(supabase),
      getSchools(supabase),
    ]);
    const year = years.find((item) => item.id === yearId && item.ends_on >= today);
    const school = schools.find((item) => item.id === schoolId);
    if (!(year && school)) {
      throw refusal(YEAR_IS_OVER);
    }
    const known = rows.some((row) => row.school_year_id === yearId && row.school_id === schoolId);
    await saveYearSchool(supabase, {
      school_year_id: yearId,
      school_id: schoolId,
      ...(!known && {
        standard_dismissal_time: school.standard_dismissal_time,
        early_dismissal_time: school.early_dismissal_time,
        weekday_dismissal_times: school.weekday_dismissal_times,
      }),
      ...values,
    });
  });
}

const serviceSchema = z.enum(['automatic', 'keep', 'stop']);

/** Whether to go to a school that year: while children ride from it, always, or no longer. */
export async function saveServiceAction(yearId: string, schoolId: string, service: string) {
  return changeYearSchool(id.parse(yearId), id.parse(schoolId), {
    service: serviceSchema.parse(service),
  });
}

export async function noDaysOffAction(yearId: string, schoolId: string) {
  return changeYearSchool(id.parse(yearId), id.parse(schoolId), { no_days_off: true });
}
