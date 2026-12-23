import { openingIsNear } from '@/asp/_components/dashboard/season';
import type { DayOfWeek } from '@/asp/_lib/engine/types';
import { getCalendarRules } from '@/asp/_lib/supabase/calendar-rules';
import type { Db } from '@/asp/_lib/supabase/db';
import { getEnrollments } from '@/asp/_lib/supabase/enrollments';
import { getYearSchools } from '@/asp/_lib/supabase/school-years';
import { createClient } from '@/asp/_lib/supabase/server';
import { getStaff } from '@/asp/_lib/supabase/staff';
import { refreshStatuses } from '@/asp/_lib/supabase/students';
import { startOfWeek } from '@/asp/_lib/utils/dates';
import { loadPlanInputs, planFrom } from '@/asp/waitlist/page/plan/load-plan';
import { brokenPromises } from '@/asp/waitlist/page/plan/promises';
import { checklist, homeByVan, type OpeningRows, ridersOf, withoutDaysOff } from './checklist';

/** Vans that take someone, by weekday, from the plan's trips. */
function vansOut(names: Record<string, string>) {
  const vans = new Map<DayOfWeek, Set<string>>();
  // A trip is van:run:weekday; one that stays at the gym is idle:van:weekday.
  for (const [van, , day] of Object.keys(names).map((id) => id.split(':'))) {
    if (van && van !== 'idle') {
      const key = day as DayOfWeek;
      vans.set(key, (vans.get(key) ?? new Set()).add(van));
    }
  }
  return Object.fromEntries([...vans].map(([day, set]) => [day, set.size]));
}

/** What a school year still needs before its first pickup. */
export async function openingOf(supabase: Db, asked?: string) {
  const [inputs, enrollments, yearSchools, rules, staff] = await Promise.all([
    loadPlanInputs(supabase, asked),
    getEnrollments(supabase),
    getYearSchools(supabase),
    getCalendarRules(supabase),
    getStaff(supabase, { isActive: true }),
  ]);
  const { year, choice, schools, vans, plans, entries } = inputs;
  const { plan } = planFrom(inputs);
  const rows: OpeningRows = {
    year,
    today: choice.today,
    enrollments: enrollments.filter((row) => row.school_year_id === year.id),
    schools,
    yearSchools,
    rules,
    vans,
    staff,
    vansOut: vansOut(plan.trips),
    hasRoutes: plans.some(
      ({ plan_date }) =>
        plan_date >= year.starts_on ||
        (year.base_week && startOfWeek(plan_date) === startOfWeek(year.base_week))
    ),
    promises: brokenPromises(entries, plan),
  };
  const { settings, before, ...shown } = choice;
  const served = new Set(
    enrollments
      .filter((row) => row.school_year_id === before?.id && row.status !== 'cancelled')
      .map((row) => row.school_id)
  );
  return { rows, served, items: checklist(rows), choice: { ...shown, year }, settings };
}

/** The page of one year: the next one, unless another is chosen. */
export async function loadOpening(asked?: string) {
  const supabase = await createClient();
  await refreshStatuses(supabase);
  const first = await openingOf(supabase, asked);
  const next = first.choice.next?.starts_on.slice(0, 4);
  const { today, year } = first.choice;
  const running = year.starts_on <= today && !openingIsNear(today, year);
  const { rows, served, items, choice, settings } =
    !asked && next && running ? await openingOf(supabase, next) : first;
  const service = new Map(
    rows.yearSchools
      .filter((row) => row.school_year_id === choice.year.id)
      .map((row) => [row.school_id, row.service])
  );
  const riders = ridersOf(rows);
  return {
    choice,
    items,
    homeByVan: homeByVan(rows),
    daysOffMissing: withoutDaysOff(rows).schools,
    classStart: settings.classStart,
    schools: rows.schools
      .map(({ id, name }) => ({
        id,
        name,
        service: service.get(id) ?? 'automatic',
        children: new Set(riders.filter((row) => row.school_id === id).map((r) => r.student_id))
          .size,
      }))
      // One that loses its last child can still be kept, so last year's are listed too.
      .filter((s) => s.children > 0 || s.service !== 'automatic' || served.has(s.id))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export type OpeningData = Awaited<ReturnType<typeof loadOpening>>;
